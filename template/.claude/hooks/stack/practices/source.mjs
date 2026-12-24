// From the react-service template: change the template, not this copy.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import { COVERAGE_RANGE, coverageHint, eslintDirective, prettierIgnores } from './directives.mjs';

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
export const CODE_EXTENSIONS = Object.keys(SCRIPT_KINDS).filter(
  (extension) => SCRIPT_KINDS[extension] !== 'JSON',
);

// The comments that tell a tool other than ESLint, Prettier or the coverage parser something,
// rather than a reader.
const MARKER =
  /^(@ts-|jscpd:ignore|gitleaks:allow|@vitest-environment\b|@jsx|[#@]__|\/\s*<reference\b|@vite-ignore|webpack[A-Z]|!)/;
const QUOTED = /"(\\.|[^"\\])*"|'(\\.|[^'\\])*'/g;

// A comment: its text as written, its words without its marks, its first and last line, whether
// it stands alone on its lines, whether braces alone hold it, as JSX holds a comment, and, in a
// script, where its text starts in the file.
function comment(text, body, start, end, alone, inJsx = false, pos = undefined) {
  return { text, body, start, end, alone, inJsx, pos };
}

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
  const kind = ts.ScriptKind[SCRIPT_KINDS[rel.split('.').pop()]];
  const file = ts.createSourceFile(rel, lines.join('\n'), ts.ScriptTarget.Latest, true, kind);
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
  forEachToken(file, (token) => {
    for (const { pos, end } of commentRanges(file.text, token)) {
      found.set(pos, commentAt(file, pos, end));
    }
  });
  return [...found.values()].sort((one, other) => one.start - other.start);
}

function commentRanges(text, token) {
  if (token.pos === token.end) return [];
  const start = token.pos === 0 ? (ts.getShebang(text) ?? '').length : token.pos;
  const leading = token.kind !== ts.SyntaxKind.JsxText && ts.getLeadingCommentRanges(text, start);
  const trailing = trailingCommentsCanFollow(token) && ts.getTrailingCommentRanges(text, token.end);
  return [...(leading || []), ...(trailing || [])];
}

function forEachToken(node, visit) {
  for (const child of node.getChildren()) {
    if (ts.isToken(child)) visit(child);
    else if (!ts.isJSDoc(child)) forEachToken(child, visit);
  }
}

function hasChildren(node) {
  return ts.isJsxElement(node) || ts.isJsxFragment(node);
}

// Inside a JSX element, what follows a tag or an expression is text or a child, never a comment.
function trailingCommentsCanFollow(token) {
  const { parent } = token;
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

// A comment stands alone when it starts its line, or when braces alone hold it, as JSX holds one.
function commentAt(file, pos, end) {
  const text = file.text.slice(pos, end);
  const start = file.getLineAndCharacterOfPosition(pos).line;
  const before = file.text.slice(file.getLineStarts()[start], pos).trim();
  const after = file.text.slice(end, file.getLineEndOfPosition(end)).trim();
  const inJsx = before === '{' && after === '}';
  return comment(
    text,
    text.startsWith('//') ? text.slice(2).trim() : blockBody(text),
    start,
    file.getLineAndCharacterOfPosition(end).line,
    before === '' || inJsx,
    inJsx,
    pos,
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

// A comment a tool reads. Of the files whose comments start with `#`, gitleaks alone reads one.
export function isDirective(found) {
  if (found.text.startsWith('#')) return found.text.includes('gitleaks:allow');
  return (
    eslintDirective(found) !== null ||
    prettierIgnores(found) ||
    coverageHint(found) !== null ||
    COVERAGE_RANGE.test(found.text) ||
    MARKER.test(found.body)
  );
}

export function isPlain(found) {
  return /^[a-z0-9]/i.test(found.body) && !isDirective(found);
}

// The comment that shares the line with code, where a short reason goes.
export function commentOn(comments, at) {
  const [found] = commentsOnLine(comments, at);
  return found ? found.body : '';
}

export function commentsOnLine(comments, at) {
  return lookup(ON_LINE, comments, commentsOnEachLine).get(at) ?? [];
}

// The words of the comment lines directly above a line, where a reason goes that does not fit on
// it. The walk passes over a directive, whose words are for its tool.
export function commentsAbove(comments, at) {
  return lookup(WORDS_ABOVE, comments, wordsAboveEachLine).get(at) ?? '';
}

// The checks ask about many lines of one file, so each lookup of its comments is built once.
const ON_LINE = new WeakMap();
const WORDS_ABOVE = new WeakMap();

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

// Nothing but a brace comes before a comment that stands alone, so no two of them end on one line.
// Taken from the top down, the words above the line after one are the words above it, then its
// own unless it is a directive.
function wordsAboveEachLine(comments) {
  const above = new Map();
  const alone = comments.filter((each) => each.alone).sort((one, other) => one.end - other.end);
  for (const found of alone) {
    const higher = above.get(found.start);
    if (!isDirective(found)) {
      above.set(found.end + 1, higher === undefined ? found.body : `${higher}\n${found.body}`);
    } else if (higher !== undefined) {
      above.set(found.end + 1, higher);
    }
  }
  return above;
}

export function lineOf(file, node) {
  return file.getLineAndCharacterOfPosition(node.getStart(file)).line;
}
