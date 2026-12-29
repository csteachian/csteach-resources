// Runs, checks and marks HTML and CSS for the HTML and CSS practice page. It needs a browser, because
// the browser itself draws the page and works out the styles: test.html runs the checks in test.js.
//
//   run(code, q, test)        looks for mistakes: { code, test, title, error: null or { line, message, tip }, parts }
//   render(frame, code, q, test)   draws the page in an iframe, and returns the iframe's document
//   mark(q, answer)           compares the answer with q.solution: { right, reason, result, test }
//
// An answer is right if it gives the same elements as the model answer, with the same text, attributes
// and styles, in every test. How it is laid out, how the CSS is written and any extra id, class, label,
// <br> or <div> don't matter. See "HTML and CSS" in README.md for the parts of a question.
//
// Pages are drawn in a sandboxed iframe with no scripts and nothing loaded from other sites.

(function () {
  const WIDTH = 480; // how wide the page is, unless a test says
  const joined = code => (Array.isArray(code) ? code.join('\n') : code || '');
  function fillBlanks(code, answers) {
    let i = 0;
    return code.replace(/____/g, () => answers[i++]);
  }
  const testsOf = q => q.tests || [{}];
  const list = words => new Set(words.split(' '));

  /* ── Reading HTML ── */
  const VOID = list('area base br col embed hr img input link meta param source track wbr');
  const RAW = list('style script textarea title');
  const TAGS = list('a abbr address article aside audio b blockquote body br button caption center cite code col colgroup ' +
    'datalist dd del details dfn div dl dt em fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 head header hr html i ' +
    'iframe img input ins kbd label legend li link main mark meta nav object ol optgroup option output p picture pre q s samp ' +
    'script section select small source span strong style sub summary sup table tbody td textarea tfoot th thead time title tr ' +
    'track u ul var video wbr');
  const TYPES = list('button checkbox color date datetime-local email file hidden image month number password radio range reset search submit tel text time url week');
  const PARENTS = { li: ['ul', 'ol'], tr: ['table', 'thead', 'tbody', 'tfoot'], td: ['tr'], th: ['tr'], option: ['select', 'optgroup', 'datalist'] };
  const NOT_IN_P = list('address article aside blockquote div fieldset footer form h1 h2 h3 h4 h5 h6 header hr main nav ol p section table ul');
  const CLOSER = {
    image: 'img', picture: 'img', link: 'a', header1: 'h1', heading: 'h1', heading1: 'h1', para: 'p', paragraph: 'p', list: 'ul', item: 'li',
    navigation: 'nav', foot: 'footer', dropdown: 'select', checkbox: 'input', radio: 'input', text: 'p', css: 'style', heading2: 'h2'
  };

  /** Reads the tags in some HTML, and stops at the first mistake: { tags: [{ name, line, end, attrs }], styles, error }. */
  function readHtml(code) {
    const tags = [];
    const styles = [];
    const open = [];
    const lineAt = i => code.slice(0, i).split('\n').length;
    const fail = (i, message, tip = '') => ({ tags, styles, error: { line: lineAt(i), message, tip } });
    const ids = new Set();
    let i = 0;
    while (i < code.length) {
      const at = code.indexOf('<', i);
      if (at < 0) break;
      if (code.startsWith('<!--', at)) {
        const end = code.indexOf('-->', at + 4);
        if (end < 0) return fail(at, 'This comment is never closed', 'A comment ends with -->');
        i = end + 3;
        continue;
      }
      if (/^<!doctype/i.test(code.slice(at, at + 9))) {
        const end = code.indexOf('>', at);
        if (end < 0) return fail(at, 'The <!DOCTYPE html> line has no >');
        i = end + 1;
        continue;
      }
      const spaced = /^<\s+\/?([a-z][a-z0-9]*)[\s>]/i.exec(code.slice(at, at + 30));
      if (spaced && TAGS.has(spaced[1].toLowerCase())) return fail(at, 'There is a space after a <', 'The name of the tag comes straight after the < with no space.');
      if (/^<\\/.test(code.slice(at, at + 2))) return fail(at, 'A closing tag uses the other slash', 'Closing tags have a forward slash, as in </p>');
      const start = /^<(\/?)([a-z][a-z0-9-]*)/i.exec(code.slice(at));
      if (!start) {
        if (/^<\/?>/.test(code.slice(at))) return fail(at, 'This tag has no name');
        i = at + 1;
        continue;
      }
      const closing = Boolean(start[1]);
      const name = start[2].toLowerCase();
      if (!TAGS.has(name)) return fail(at, `There is no <${name}> tag in HTML`, CLOSER[name] ? `Did you mean <${CLOSER[name]}>?` : 'Check how it is spelled.');

      // The attributes, up to the >
      const attrs = {};
      let j = at + start[0].length;
      for (;;) {
        const rest = code.slice(j);
        const space = /^[\s/]*/.exec(rest)[0].length;
        if (space) { j += space; continue; }
        if (!rest || rest[0] === '<') return fail(at, `The <${start[1]}${name} tag has no > at the end`);
        if (rest[0] === '>') break;
        if (/^[“”‘’]/.test(rest)) return fail(j, 'This tag has curly quotes', 'Code needs straight quotes, like "this".');
        const attr = /^([^\s=>"'<\/]+)(\s*=\s*)?/.exec(rest);
        if (!attr) return fail(j, `There is a quote or an = out of place in the <${name}> tag`, 'An attribute is written name="value".');
        j += attr[0].length;
        let value = '';
        if (attr[2]) {
          const quote = code[j];
          if (/[“”‘’]/.test(quote || '')) return fail(j, 'This tag has curly quotes', 'Code needs straight quotes, like "this".');
          if (quote === '"' || quote === "'") {
            const end = code.indexOf(quote, j + 1);
            value = end < 0 ? '' : code.slice(j + 1, end);
            if (end < 0 || /[<>\n]/.test(value)) return fail(j, `A quote is missing after ${attr[1]}=`, 'The value needs a quote at both ends.');
            j = end + 1;
          } else {
            value = /^[^\s>]*/.exec(code.slice(j))[0];
            if (!value) return fail(j, `${attr[1]}= has no value`);
            j += value.length;
          }
        }
        if (closing) return fail(at, `A closing tag can't have attributes`, `Put them in the opening <${name}> tag.`);
        const key = attr[1].toLowerCase();
        if (key in attrs) return fail(at, `This <${name}> has two ${key} attributes`);
        attrs[key] = value;
      }
      i = j + 1;

      if (closing) {
        if (VOID.has(name)) return fail(at, `<${name}> doesn't have a closing tag`, `Take out the </${name}>.`);
        const top = open[open.length - 1];
        if (!top || !open.some(tag => tag.name === name)) return fail(at, `There is a </${name}> with no <${name}> to close`);
        if (top.name !== name) return fail(top.at, `This <${top.name}> isn't closed before the </${name}>`, `Close the last tag you opened first.`);
        top.end = lineAt(at);
        open.pop();
        continue;
      }
      const parent = open[open.length - 1];
      if (PARENTS[name] && !(parent && PARENTS[name].includes(parent.name))) {
        return fail(at, `This <${name}> isn't directly inside a <${PARENTS[name].slice(0, name === 'li' ? 2 : 1).join('> or <')}>`);
      }
      const p = open.find(tag => tag.name === 'p');
      if (p && NOT_IN_P.has(name)) return fail(p.at, `This <p> isn't closed before the <${name}>`, `A paragraph can't have a <${name}> inside it.`);
      if ((name === 'body' && parent && parent.name === 'head') || (name === 'head' && parent && parent.name !== 'html')) return fail(at, `<${name}> is in the wrong place`, 'The <head> is closed before the <body> starts.');
      if (name === 'input' && attrs.type && !TYPES.has(attrs.type.trim().toLowerCase())) return fail(at, `There is no input type called ${attrs.type}`, attrs.type.toLowerCase() === 'textarea' ? 'A textarea has its own tag.' : 'Check how it is spelled.');
      if (attrs.id) {
        if (ids.has(attrs.id)) return fail(at, `Two elements have the id "${attrs.id}"`, 'An id can only be used once on a page. Use a class for more than one.');
        ids.add(attrs.id);
      }
      const tag = { name, at, line: lineAt(at), end: lineAt(at), attrs };
      tags.push(tag);
      if (attrs.style !== undefined) {
        const problem = readDeclarations(attrs.style, tag.line, () => tag.line).error;
        if (problem) return { tags, styles, error: problem };
      }
      if (VOID.has(name)) continue;
      open.push(tag);
      if (RAW.has(name)) {
        const end = code.toLowerCase().indexOf(`</${name}`, i);
        if (end < 0) return fail(at, `This <${name}> is never closed`, `It needs a </${name}>.`);
        if (name === 'style') styles.push({ css: code.slice(i, end), line: lineAt(i) });
        i = end;
      }
    }
    const left = open.pop();
    return left ? fail(left.at, `This <${left.name}> is never closed`, `It needs a </${left.name}>.`) : { tags, styles, error: null };
  }

  /* ── Reading CSS ── */
  const SPELLING = [[/colour/, 'color'], [/centre/, 'center'], [/grey/, 'gray'], [/^font-colou?r$|^text-colou?r$/, 'color'], [/^text-size$/, 'font-size'], [/^font$/, 'font-family'], [/^align$|^text-alignment$/, 'text-align'], [/^bg-?color$/, 'background-color'], [/^list-style-types$/, 'list-style-type']];

  function readDeclarations(text, firstLine, lineAt) {
    const decls = [];
    let from = 0;
    for (const piece of text.split(';')) {
      const line = lineAt(from + piece.search(/\S|$/));
      from += piece.length + 1;
      if (!piece.trim()) continue;
      const fail = (message, tip = '') => ({ decls, error: { line, message, tip } });
      const colon = piece.indexOf(':');
      if (/[“”‘’]/.test(piece)) return fail('There are curly quotes in the CSS', 'Code needs straight quotes, like "this".');
      if (colon < 0) return fail(`"${piece.trim().split('\n')[0]}" has no colon`, 'A colon goes between the property and its value.');
      const prop = piece.slice(0, colon).trim().toLowerCase();
      const value = piece.slice(colon + 1).trim();
      const plain = value.replace(/\s*!\s*important$/i, '');
      if (/:/.test(value.replace(/"[^"]*"|'[^']*'|\([^)]*\)/g, ''))) return fail(`There is no semicolon after the ${prop} value`, 'Every property: value pair ends with a semicolon.');
      if (!value) return fail(`${prop} has no value`);
      if (!CSS.supports(prop, 'inherit')) {
        const fix = SPELLING.find(([wrong, right]) => wrong.test(prop) && CSS.supports(prop.replace(wrong, right), 'inherit'));
        return fail(`There is no CSS property called ${prop}`, fix ? `Did you mean ${prop.replace(fix[0], fix[1])}?` : 'Check how it is spelled.');
      }
      if (!CSS.supports(prop, plain)) {
        const tip = /(^|\s)\d*\.?\d+(\s|$)/.test(plain) ? 'A size needs a unit straight after the number, such as px.'
          : /centre/i.test(plain) ? 'CSS uses the American spelling: center.'
            : /\d\s+px/.test(plain) ? 'There is no space between the number and px.' : 'Check the spelling, and what values this property can have.';
        return fail(`${plain} isn't a value that ${prop} can have`, tip);
      }
      decls.push({ prop, value, line });
    }
    return { decls, error: null };
  }

  /** Reads CSS, and stops at the first mistake: { rules: [{ selector, line, end, media, decls }], error }. */
  function readCss(css, firstLine = 1) {
    const code = css.replace(/\/\*[\s\S]*?\*\//g, comment => comment.replace(/[^\n]/g, ' '));
    const lineAt = i => firstLine + code.slice(0, i).split('\n').length - 1;
    const rules = [];
    const problem = (i, message, tip = '') => ({ line: lineAt(i), message, tip });
    if (code.includes('/*')) return { rules, error: problem(code.indexOf('/*'), 'This comment is never closed', 'A comment in CSS ends with */') };
    let i = 0;
    function block(media, startedAt) {
      for (;;) {
        i += /^\s*/.exec(code.slice(i))[0].length;
        if (i >= code.length) return media ? problem(startedAt, 'This @media has no } at the end', 'It needs a } for the last rule, then another for the @media.') : null;
        if (code[i] === '}') {
          if (!media) return problem(i, 'There is a } with no { to close');
          i++;
          return null;
        }
        const at = i;
        const next = code.slice(i).search(/[{};]/);
        const prelude = (next < 0 ? code.slice(i) : code.slice(i, i + next)).trim();
        const shown = prelude.split('\n')[0];
        if (next < 0 || code[i + next] !== '{') return problem(at, `There is no { after ${shown || 'the selector'}`, 'A rule is written selector { property: value; }');
        i += next + 1;
        if (prelude[0] === '@') {
          const query = /^@media\b\s*([\s\S]*)$/i.exec(prelude);
          if (!query) return problem(at, `${shown} isn't something this page can use`, 'A media query starts with @media');
          if (media) return problem(startedAt, 'This @media has no } at the end', 'It needs a } for the last rule, then another for the @media.');
          const text = query[1].replace(/\s+/g, ' ').trim();
          if (!text || (matchMedia(text).media === 'not all') || !/^(all|screen|print|only|not|and|,|\s|\([^()]*\))+$/i.test(text)) {
            return problem(at, `"${shown}" isn't a media query that works`, 'The type comes first, then "and", then the feature in round brackets.');
          }
          const inside = block(text, at);
          if (inside) return inside;
          continue;
        }
        if (/[<>]/.test(prelude.replace(/\s>\s/g, ''))) return problem(at, `${shown} isn't a selector`, 'In CSS, the name of a tag has no < > around it.');
        try { document.createDocumentFragment().querySelector(prelude); } catch (err) {
          return problem(at, `${shown} isn't a selector`, /\n/.test(prelude) ? 'Is there a { missing on the line above?' : /,\s*$/.test(prelude) ? 'There is a comma with nothing after it.' : 'Check the spelling and the punctuation.');
        }
        const close = code.slice(i).search(/[{}]/);
        if (close < 0 || code[i + close] === '{') return problem(at, `The rule for ${shown} has no } at the end`);
        const start = i;
        const { decls, error } = readDeclarations(code.slice(i, i + close), 0, n => lineAt(start + n));
        if (error) return error;
        i += close + 1;
        rules.push({ selector: prelude.replace(/\s+/g, ' '), line: lineAt(at), end: lineAt(i - 1), media, decls });
      }
    }
    return { rules, error: block('', 0) };
  }

  /** Reads an answer to a question: its tags, its CSS rules, and the first mistake in it. */
  function read(code, q) {
    if (q.lang === 'css') return Object.assign({ tags: [] }, readCss(code));
    const { tags, styles, error } = readHtml(code);
    const rules = [];
    let first = error;
    styles.forEach(style => {
      const css = readCss(style.css, style.line);
      rules.push(...css.rules);
      if (css.error && (!first || css.error.line < first.line)) first = css.error;
    });
    return { tags, rules, error: first };
  }

  /* ── Drawing the page ── */
  /** The page an answer makes, before anything is drawn. Every element is numbered, in order. */
  function parse(code, q) {
    const css = q.lang === 'css';
    const doc = new DOMParser().parseFromString(css ? joined(q.page) : code, 'text/html');
    doc.querySelectorAll('*').forEach((node, i) => node.setAttribute('data-n', i));
    // The stylesheet in the question. A whole page has to link to it; part of a page is taken to be linked already.
    const sheet = css ? code : joined(q.css);
    if (sheet && (css || !/<(head|link)\b/i.test(code))) {
      const style = doc.createElement('style');
      style.textContent = sheet;
      doc.head.append(style);
    }
    return doc;
  }

  const PICTURE = (emoji, colour, w = 160, h = 110) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="${colour}"/><text x="50%" y="54%" font-size="${h * 0.55}" text-anchor="middle" dominant-baseline="middle">${emoji}</text></svg>`)}`;

  /** What the browser is sent: the page made safe, with the question's own files put in. */
  function source(doc, q) {
    const page = doc.cloneNode(true);
    page.querySelectorAll('script, base, object, embed, meta[http-equiv]').forEach(node => node.remove());
    page.querySelectorAll('iframe').forEach(node => { node.removeAttribute('src'); node.removeAttribute('srcdoc'); });
    page.querySelectorAll('*').forEach(node => Array.from(node.attributes).forEach(a => { if (/^on/i.test(a.name)) node.removeAttribute(a.name); }));
    // There are no sound or video files, and a browser keeps trying to load one it can't have.
    page.querySelectorAll('source, audio, video').forEach(node => { node.removeAttribute('src'); node.removeAttribute('srcset'); node.removeAttribute('poster'); });
    page.querySelectorAll('img[src]').forEach(node => {
      const picture = (q.pictures || {})[clean(node.getAttribute('src'))];
      if (picture) node.setAttribute('src', PICTURE(...picture));
    });
    page.querySelectorAll('link').forEach(node => {
      if ((node.getAttribute('rel') || '').toLowerCase() === 'stylesheet' && clean(node.getAttribute('href') || '') === 'styles.css') {
        const style = page.createElement('style');
        if (node.media) style.media = node.media;
        style.textContent = joined(q.css);
        node.after(style);
      }
      node.remove();
    });
    // Links go nowhere here: the page around says where they would go.
    page.querySelectorAll('a[href]').forEach(node => { node.setAttribute('data-href', node.getAttribute('href')); node.setAttribute('href', 'javascript:void 0'); node.removeAttribute('target'); });
    const policy = page.createElement('meta');
    policy.setAttribute('http-equiv', 'Content-Security-Policy');
    policy.setAttribute('content', "default-src 'none'; img-src data:; style-src 'unsafe-inline'; form-action 'none'");
    page.head.prepend(policy);
    return `<!DOCTYPE html>${page.documentElement.outerHTML}`;
  }

  /** Draws a page in an iframe that is already in the document. */
  function draw(frame, doc, q, test = {}) {
    frame.setAttribute('sandbox', 'allow-same-origin allow-forms'); // no scripts
    frame.style.width = `${test.width || WIDTH}px`;
    const drawn = frame.contentDocument;
    drawn.open();
    drawn.write(source(doc, q));
    drawn.close();
    // Browsers can't be told to print or to point at something, so change the rules to match.
    const media = text => text.split(',').map(part => {
      const query = part.trim().replace(/^only\s+/i, '');
      if (/^print\b/i.test(query)) return query.replace(/^print/i, 'all');
      return /^screen\b/i.test(query) ? 'not all' : query;
    }).join(', ');
    const walk = rules => Array.from(rules).forEach(rule => {
      if (test.print && rule.media) rule.media.mediaText = media(rule.media.mediaText);
      if (test.hover && rule.selectorText && rule.selectorText.includes(':hover')) rule.selectorText = rule.selectorText.replace(/:hover/g, '.is-pointed-at');
      if (rule.cssRules) walk(rule.cssRules);
    });
    Array.from(drawn.styleSheets).forEach(sheet => {
      if (test.print && sheet.media.mediaText) sheet.media.mediaText = media(sheet.media.mediaText);
      walk(sheet.cssRules);
    });
    if (test.hover) for (let node = drawn.querySelector(test.hover); node; node = node.parentElement) node.classList.add('is-pointed-at');
    return drawn;
  }
  const render = (frame, code, q, test) => draw(frame, parse(code, q), q, test);

  function run(code, q, test) {
    const { tags, rules, error } = read(code, q);
    return { code, test: test || testsOf(q)[0], title: parse(code, q).title, error, parts: [...rules.map(rule => ({ rule, line: rule.line, end: rule.end })), ...tags.map(tag => ({ tag, line: tag.line, end: tag.end }))].sort((a, b) => a.line - b.line) };
  }

  /* ── Comparing two pages ── */
  const clean = path => path.trim().replace(/^\.\//, '');
  const words = text => text.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').replace(/\s+(?=[.,:;!?])/g, '').trim();
  const BOOLEAN = list('required controls checked selected disabled readonly multiple autoplay loop muted hidden');
  const MATTERS = list('required min max minlength maxlength pattern step disabled readonly checked selected multiple type method controls autoplay loop muted hidden colspan rowspan media');
  const EXACT = list('id name');

  function attributes(node) {
    const found = {};
    Array.from(node.attributes).forEach(a => { if (a.name !== 'data-n' && a.name !== 'style') found[a.name] = a.value; });
    const tag = node.localName;
    if (tag === 'input' || tag === 'button') found.type = node.type;
    if (tag === 'form') found.method = node.method;
    if (tag === 'option' && !('value' in found)) found.value = words(node.textContent);
    if (tag === 'button' && node.type === 'submit') found.value = words(node.textContent);
    if (tag === 'input' && node.type === 'submit' && !('value' in found)) found.value = 'Submit';
    Object.keys(found).forEach(name => {
      if (BOOLEAN.has(name)) found[name] = '';
      else if (/^(href|src|action)$/.test(name)) found[name] = clean(found[name]).replace(/^(https?:\/\/[^/]+)\/$/i, '$1');
      else if (!EXACT.has(name) && name !== 'class') found[name] = words(found[name]).toLowerCase();
    });
    return found;
  }
  /** The name of an element. A submit button can be made with either tag. */
  const nameOf = node => (node.localName === 'button' && node.type === 'submit' ? 'input' : node.localName);

  function comparePages(model, answer, q) {
    const has = tag => Boolean(model.querySelector(tag));
    const always = ['tbody', 'thead', 'tfoot'];
    const skip = new Set([...always, ...['label', 'div', 'span', 'fieldset'].filter(tag => !has(tag))]); // look inside these
    const drop = new Set(['script', 'style', ...['br', 'hr'].filter(tag => !has(tag))]);
    const pairs = [];
    function inside(node) {
      const parts = [];
      const add = from => from.childNodes.forEach(child => {
        if (child.nodeType === 3) {
          if (typeof parts[parts.length - 1] === 'string') parts[parts.length - 1] += child.data;
          else parts.push(child.data);
        } else if (child.nodeType === 1 && !drop.has(child.localName)) {
          if (skip.has(child.localName)) { parts.push(' '); add(child); } else parts.push(child);
        }
      });
      add(node);
      const merged = [];
      parts.forEach(part => {
        if (typeof part === 'string' && typeof merged[merged.length - 1] === 'string') merged[merged.length - 1] += part;
        else merged.push(part);
      });
      return merged.map(part => (typeof part === 'string' ? words(part) : part)).filter(part => part !== '');
    }
    const any = q.any || [];
    function compare(want, got) {
      pairs.push([want, got]);
      const tag = nameOf(want);
      const [a, b] = [attributes(want), attributes(got)];
      for (const name of Object.keys(a)) {
        if (!(name in b)) return `Something is missing from your <${tag}> tag.`;
        if (any.includes(name)) { if (!b[name]) return `The ${name} in your <${tag}> tag is empty.`; continue; }
        const same = name === 'class' ? a.class.split(/\s+/).every(c => b.class.split(/\s+/).includes(c)) : a[name] === b[name];
        if (!same) return tag === 'input' && name === 'type' ? 'One of your <input> tags is the wrong type.' : `The ${name} in your <${tag}> tag isn't right.`;
      }
      const extra = Object.keys(b).find(name => MATTERS.has(name) && !(name in a));
      if (extra) return `Your <${tag}> tag has ${extra}, which it doesn't need.`;
      if (tag === 'input') return '';

      const [wants, gots] = [inside(want), inside(got)];
      const where = tag === 'body' ? 'your page' : `your <${tag}>`;
      for (let i = 0; i < Math.max(wants.length, gots.length); i++) {
        const [w, g] = [wants[i], gots[i]];
        const before = gots[i - 1];
        const after = !before ? `at the start of ${where}` : typeof before === 'string' ? `after "${before.slice(0, 30)}"` : `after the <${nameOf(before)}>`;
        if (g === undefined) return `Something is missing ${i ? after : `from ${where}`}.`;
        if (w === undefined) return typeof g === 'string' ? `There is extra text in ${where}: "${g.slice(0, 40)}".` : `There is something extra in ${where}: <${nameOf(g)}>.`;
        if (typeof w === 'string') {
          if (typeof g !== 'string') return `Some text is missing ${after}.`;
          if (w.toLowerCase() !== g.toLowerCase()) return `"${g.slice(0, 40)}" isn't the text it should be. Check it for typing mistakes.`;
        } else if (typeof g === 'string') return `"${g.slice(0, 40)}" isn't inside the right tag.`;
        else if (nameOf(w) !== nameOf(g)) return `<${nameOf(g)}> isn't the right tag ${after}.`;
        else {
          const problem = compare(w, g);
          if (problem) return problem;
        }
      }
      return '';
    }

    // Tags in the <head> only count if the model answer has them.
    if (model.title && model.title !== answer.title) return { problem: answer.querySelector('head > title') ? 'The title of the page isn\'t right.' : 'The page has no title in its <head>.' };
    for (const link of model.querySelectorAll('head > link')) {
      const same = Array.from(answer.querySelectorAll('head > link')).some(other => ['rel', 'href'].every(name => attributes(link)[name] === attributes(other)[name]));
      if (!same) return { problem: 'The page isn\'t linked to its stylesheet.' };
    }
    return { problem: compare(model.body, answer.body), pairs };
  }

  const SIDES = ['top', 'right', 'bottom', 'left'];
  const STYLES = [
    ['float', 'float'], ['display', 'display'], ['color', 'text colour'], ['background-color', 'background colour'], ['font-family', 'font'], ['font-size', 'text size'],
    ['font-weight', 'boldness'], ['font-style', 'style of the text'], ['text-align', 'alignment'], ['text-decoration-line', 'underline'],
    ['clear', 'clear'], ['list-style-type', 'list style'], ['width', 'width'], ['height', 'height'], ['max-width', 'maximum width'],
    ...SIDES.map(side => [`margin-${side}`, 'margin']), ...SIDES.map(side => [`padding-${side}`, 'padding']),
    ...SIDES.map(side => [`border-${side}-width`, 'border']), ...SIDES.map(side => [`border-${side}-style`, 'border']),
    ['border-collapse', 'border'], ['visibility', 'visibility'], ['position', 'position']
  ];

  /** Reads the styles of each element, with the page hidden so that sizes are what the CSS says and not what they came out as. */
  function stylesIn(drawn, nodes) {
    const view = drawn.defaultView;
    drawn.documentElement.style.setProperty('display', 'none', 'important');
    return nodes.map(node => {
      const style = view.getComputedStyle(drawn.querySelector(`[data-n="${node.getAttribute('data-n')}"]`));
      return STYLES.map(([prop]) => {
        const value = style.getPropertyValue(prop);
        return prop === 'font-family' ? value.split(',')[0].replace(/["']/g, '').trim().toLowerCase() : value;
      });
    });
  }

  let hidden = null;
  /** An iframe for marking, off the edge of the screen. */
  function markingFrame() {
    if (hidden && hidden.isConnected) return hidden;
    hidden = document.createElement('iframe');
    hidden.setAttribute('aria-hidden', 'true');
    hidden.tabIndex = -1;
    hidden.title = 'Marking';
    hidden.style.cssText = 'position:fixed;left:-9999px;top:0;height:600px;border:0;visibility:hidden;max-width:none';
    document.body.append(hidden);
    return hidden;
  }

  /** The first style that is different, in words, or ''. */
  function compareStyles(model, answer, pairs, q, test) {
    const frame = markingFrame();
    // Old-style borders on a table don't matter.
    answer.querySelectorAll('table[border]').forEach(table => table.removeAttribute('border'));
    const want = stylesIn(draw(frame, model, q, test), pairs.map(pair => pair[0]));
    const got = stylesIn(draw(frame, answer, q, test), pairs.map(pair => pair[1]));
    const isHidden = STYLES.findIndex(([prop]) => prop === 'display');
    const unseen = []; // hidden in both, so nothing else about them, or in them, matters
    for (let i = 0; i < pairs.length; i++) {
      if (unseen.some(node => node.contains(pairs[i][1]))) continue;
      if (want[i][isHidden] === 'none' && got[i][isHidden] === 'none') { unseen.push(pairs[i][1]); continue; }
      const at = STYLES.findIndex((_, s) => want[i][s] !== got[i][s]);
      if (at >= 0) {
        const node = pairs[i][1];
        const label = node.id ? ` with the id ${node.id}` : node.className ? ` with the class ${node.className}` : '';
        return node.localName === 'body' ? `the ${STYLES[at][1]} of the page isn't right` : `the ${STYLES[at][1]} of the <${nameOf(node)}>${label} isn't right`;
      }
    }
    return '';
  }

  const NEEDS = {
    descendant: [r => r.rules.some(rule => /[\w)\]]\s+[\w.#]/.test(rule.selector)), 'Use a descendant selector, which has a space between two names.'],
    grouping: [r => r.rules.some(rule => rule.selector.includes(',')), 'Group the selectors, so that the same styles are only written once.'],
    internal: [r => r.tags.some(tag => tag.name === 'style'), 'Put the CSS in a <style> element in the <head>.'],
    media: [r => r.rules.some(rule => rule.media), 'Use a media query.']
  };

  function mark(q, answer) {
    const solution = joined(q.solution);
    const result = run(answer, q);
    const wrong = (reason, test) => ({ right: false, reason, test, result: test ? Object.assign(result, { test }) : result });
    if (result.error) return wrong(`Line ${result.error.line}: ${result.error.message}. ${result.error.tip}`.trim());
    const reading = read(answer, q);
    if (q.lang !== 'css') {
      // Browsers add these tags if they are missing, so look for them in the code.
      const typed = code => ['html', 'head', 'title', 'body'].filter(name => new RegExp(`<${name}\\b`, 'i').test(code));
      const missing = typed(solution).find(name => !typed(answer).includes(name));
      if (missing) return wrong('One of the tags that every page needs is missing.');
    }
    const { problem, pairs } = comparePages(parse(solution, q), parse(answer, q), q);
    if (problem) return wrong(problem);
    for (const test of testsOf(q)) {
      const style = compareStyles(parse(solution, q), parse(answer, q), pairs, q, test);
      if (style) {
        const page = parse(answer, q);
        const unused = reading.rules.find(rule => !page.querySelector(rule.selector.replace(/:(hover|link|visited|active|focus)\b/g, '')));
        if (unused) return wrong(`${unused.selector} doesn't match anything on the page.`, test);
        return wrong(`${test.when ? `When ${test.when}, ${style}` : style[0].toUpperCase() + style.slice(1)}.`, test);
      }
    }
    if (q.otherPage) {
      const other = Object.assign({}, q, { page: q.otherPage });
      const [model, page] = [parse(solution, other), parse(answer, other)];
      const elements = doc => Array.from(doc.body.querySelectorAll('*'));
      const both = elements(model).map((node, i) => [node, elements(page)[i]]);
      for (const test of testsOf(q)) {
        if (compareStyles(model, page, both, other, test)) return wrong('It works on this page, but on a page with more on it your selector would choose the wrong elements.');
      }
    }
    const need = (q.needs || []).find(name => !NEEDS[name][0](reading));
    if (need) return wrong(`It looks right, but the task asks for something else. ${NEEDS[need][1]}`);
    return { right: true, reason: '', result };
  }

  window.webEngine = { run, render, parse, mark, fillBlanks, joined, readHtml, readCss, testsOf, WIDTH };
})();
