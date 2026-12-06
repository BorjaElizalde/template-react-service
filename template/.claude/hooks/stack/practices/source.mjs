// From the react-service template: change the template, not this copy.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
export const CHECKOUT = new URL('../../../..', import.meta.url);

// The lines of a file of the checkout, or null when it has none there.
export function linesOnDisk(rel) {
  try {
    return readFileSync(fileURLToPath(new URL(rel, CHECKOUT)), 'utf8').split('\n');
  } catch {
    return null;
  }
}

// The project's own typescript, which only a script or a tsconfig needs: the first parse loads it,
// so a checkout with no node_modules still checks every other file.
export let ts;

const SCRIPT_KINDS = {
  ts: 'TS',
  mts: 'TS',
  cts: 'TS',
  tsx: 'TSX',
  jsx: 'JSX',
  js: 'JS',
  mjs: 'JS',
  cjs: 'JS',
  json: 'JSON',
  jsonc: 'JSON',
};

// A comment that tells a tool something, rather than a reader.
const DIRECTIVE =
  /^(eslint\b|globals?\s|exported\s|@ts-|prettier-ignore|(v8|c8|istanbul)\s+ignore\b|jscpd:ignore|gitleaks:allow|@vitest-environment\b|@jsx|[#@]__|\/\s*<reference\b|@vite-ignore|webpack[A-Z]|!)/;
const QUOTED = /"(\\.|[^"\\])*"|'(\\.|[^'\\])*'/g;

// A comment: its text as written, its words without its marks, its first and last line, and
// whether it starts its line.
function comment(text, body, start, end, alone) {
  return { text, body, start, end, alone };
}

// The syntax tree and comments of a script, or of JSON as tsconfig.json holds it, with comments;
// null when the file does not parse.
export function parse(rel, lines) {
  ts ??= typescript();
  const kind = ts.ScriptKind[SCRIPT_KINDS[rel.split('.').pop()]];
  const file = ts.createSourceFile(rel, lines.join('\n'), ts.ScriptTarget.Latest, true, kind);
  return file.parseDiagnostics.length > 0 ? null : { file, comments: commentsOf(file) };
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

function commentAt(file, pos, end) {
  const text = file.text.slice(pos, end);
  const start = file.getLineAndCharacterOfPosition(pos).line;
  const lineStart = file.getLineStarts()[start];
  return comment(
    text,
    text.startsWith('//') ? text.slice(2).trim() : blockBody(text),
    start,
    file.getLineAndCharacterOfPosition(end).line,
    file.text.slice(lineStart, pos).trim() === '',
  );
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
    return [comment(text, text.replace(/^#+\s?/, ''), at, at, line.trimStart().startsWith('#'))];
  });
}

function hashComment(line) {
  // A `#` glued to the text before it is no comment in YAML or a recipe (`url: x.test/#frag`).
  if (line.trimStart().startsWith('#')) return line.trim();
  const match = /\s(#.*)$/.exec(line.replace(QUOTED, '""'));
  return match ? match[1].trim() : null;
}

export function isDirective(found) {
  return DIRECTIVE.test(found.body);
}

export function isPlain(found) {
  return /^[a-z0-9]/i.test(found.body) && !isDirective(found);
}

// The comment that shares the line with code, where a short reason goes.
export function commentOn(comments, at) {
  const found = comments.find((each) => each.start <= at && at <= each.end);
  return found ? found.body : '';
}

// The words of the comment lines directly above a line, where a reason goes that does not fit on it.
export function commentsAbove(comments, at) {
  const above = [];
  let line = at - 1;
  for (;;) {
    const found = comments.find((each) => each.end === line && each.alone && !isDirective(each));
    if (!found) break;
    above.unshift(found.body);
    line = found.start - 1;
  }
  return above.join('\n');
}

export function lineOf(file, node) {
  return file.getLineAndCharacterOfPosition(node.getStart(file)).line;
}
