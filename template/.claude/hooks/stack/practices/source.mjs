// From the react-service template: change the template, not this copy.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

import { COVERAGE_RANGE, coverageHint, eslintDirective, prettierIgnores } from './directives.mjs';

const require = createRequire(import.meta.url);
const CHECKOUT = new URL('../../../..', import.meta.url);

// The project's own typescript, which only a script or a tsconfig needs: the first parse loads it,
// so a checkout with no node_modules still checks every other file.
export let ts;

// The comments that tell a tool other than ESLint, Prettier or the coverage parser something,
// rather than a reader.
const MARKER =
  /^(@ts-|jscpd:ignore|gitleaks:allow|@vitest-environment\b|@jsx|[#@]__|\/\s*<reference\b|@vite-ignore|webpack[A-Z])/;
const KEPT_BY_A_BUNDLER = /^\/[/*]!/;
const QUOTED = /"(\\.|[^"\\])*"|'(\\.|[^'\\])*'/g;

// The syntax tree and comments of a script, or of JSON as tsconfig.json holds it, with comments;
// null when the file does not parse.
export function parse(rel, lines) {
  const source = read(rel, lines);
  return source.parses ? source : null;
}

// The same for a file that does not parse, whose tree TypeScript still builds: one that misses a
// closing brace keeps every comment, while conflict markers or an open template string hide
// comments after them.
export function read(rel, lines) {
  ts ??= typescript();
  const file = ts.createSourceFile(rel, lines.join('\n'), ts.ScriptTarget.Latest, true);
  return { file, comments: commentsOf(file), parses: file.parseDiagnostics.length === 0 };
}

// This checkout's, else the one NODE_PATH names, else this checkout's after the install that its
// first commit runs. The guard reads the checks' stdout, so make's goes nowhere.
function typescript() {
  try {
    return require('typescript');
  } catch {
    execFileSync('make', ['--silent', 'node_modules/.package-lock.json'], {
      cwd: CHECKOUT,
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    return require('typescript');
  }
}

function commentsOf(file) {
  const found = new Map();
  // TypeScript stops at the first comment for which its callback returns a value.
  const add = (pos, end) => {
    found.set(pos, commentAt(file, pos, end));
  };
  const { text } = file;
  forEachToken(file, (token) => {
    if (token.pos === token.end) return;
    if (token.kind !== ts.SyntaxKind.JsxText) {
      const start = token.pos === 0 ? (ts.getShebang(text) ?? '').length : token.pos;
      ts.forEachLeadingCommentRange(text, start, add);
    }
    if (trailingCommentsCanFollow(token)) ts.forEachTrailingCommentRange(text, token.end, add);
  });
  return [...found.values()].sort((one, other) => one.start - other.start);
}

function forEachToken(node, visit) {
  for (const child of node.getChildren()) {
    if (ts.isToken(child)) visit(child);
    else if (!ts.isJSDoc(child)) forEachToken(child, visit);
  }
}

// Inside a JSX element, what follows a tag or an expression is text or a child, never a comment.
function trailingCommentsCanFollow(token) {
  const { parent } = token;
  const hasChildren = (node) => ts.isJsxElement(node) || ts.isJsxFragment(node);
  if (token.kind === ts.SyntaxKind.CloseBraceToken) {
    return !(ts.isJsxExpression(parent) && hasChildren(parent.parent));
  }
  if (token.kind !== ts.SyntaxKind.GreaterThanToken) return true;
  // A `>` that does not end its tag closes the tag's type arguments.
  if (ts.isJsxOpeningElement(parent)) return token.end !== parent.end;
  if (ts.isJsxOpeningFragment(parent)) return false;
  if (ts.isJsxSelfClosingElement(parent)) {
    return token.end !== parent.end || !hasChildren(parent.parent);
  }
  if (ts.isJsxClosingElement(parent) || ts.isJsxClosingFragment(parent)) {
    return !hasChildren(parent.parent.parent);
  }
  return true;
}

// A comment: its text as written, its body without its marks, and its first and last line. It
// stands alone when it starts its line, or when braces alone hold it, as JSX holds one.
function commentAt(file, pos, end) {
  const text = file.text.slice(pos, end);
  const start = file.getLineAndCharacterOfPosition(pos).line;
  const before = file.text.slice(file.getLineStarts()[start], pos).trim();
  const after = file.text.slice(end, file.getLineEndOfPosition(end)).trim();
  const inJsx = before === '{' && after === '}';
  return {
    text,
    body: text.startsWith('//') ? text.slice(2).trim() : blockBody(text),
    start,
    end: file.getLineAndCharacterOfPosition(end).line,
    alone: before === '' || inJsx,
    inJsx,
    pos,
  };
}

function blockBody(text) {
  const lines = text.slice(2, -2).split('\n');
  return lines
    .map((line) => line.replace(/^\s*\*+\s?/, ''))
    .join('\n')
    .trim();
}

// The comments of a file whose comments start with `#`: a Makefile, YAML, an ignore file.
export function hashComments(lines) {
  return lines.flatMap((line, at) => {
    const text = hashComment(line);
    if (text === null) return [];
    return [{ text, body: text.replace(/^#+\s?/, ''), start: at, end: at }];
  });
}

function hashComment(line) {
  // A `#` glued to the text before it is no comment in YAML or a recipe (`url: x.test/#frag`).
  if (line.trimStart().startsWith('#')) return line.trim();
  const match = /\s(#.*)$/.exec(line.replace(QUOTED, '""'));
  return match ? match[1].trim() : null;
}

// A comment a tool reads. Of the files whose comments start with `#`, gitleaks alone reads one.
export function isDirective(found) {
  if (found.text.startsWith('#')) return found.text.includes('gitleaks:allow');
  return (
    eslintDirective(found) !== null ||
    prettierIgnores(found) ||
    coverageHint(found) !== null ||
    COVERAGE_RANGE.test(found.text) ||
    MARKER.test(found.body) ||
    KEPT_BY_A_BUNDLER.test(found.text)
  );
}

export function isPlain(found) {
  return /^[a-z0-9]/i.test(found.body) && !isDirective(found);
}

export function commentsOnLine(comments, at) {
  return lookup(ON_LINE, comments, commentsOnEachLine).get(at) ?? [];
}

export function wordsOf(comments) {
  return comments.map((found) => found.body).join('\n');
}

export function commentsAbove(comments, at) {
  return lookup(ABOVE, comments, commentsAboveEachLine).get(at) ?? [];
}

// The checks ask about many lines of one file, so each lookup of its comments is built once.
const ON_LINE = new WeakMap();
const ABOVE = new WeakMap();

function lookup(built, comments, build) {
  if (!built.has(comments)) built.set(comments, build(comments));
  return built.get(comments);
}

function commentsOnEachLine(comments) {
  const lines = new Map();
  for (const each of comments) {
    for (let line = each.start; line <= each.end; line += 1) {
      if (!lines.has(line)) lines.set(line, []);
      lines.get(line).push(each);
    }
  }
  return lines;
}

function commentsAboveEachLine(comments) {
  const above = new Map();
  const alone = comments.filter((each) => each.alone).sort((one, other) => one.end - other.end);
  for (const found of alone) {
    const higher = above.get(found.start) ?? [];
    above.set(found.end + 1, isDirective(found) ? higher : [...higher, found]);
  }
  return above;
}

export function lineOf(file, node) {
  return file.getLineAndCharacterOfPosition(node.getStart(file)).line;
}
