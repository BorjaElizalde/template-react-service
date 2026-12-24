// From the react-service template: change the template, not this copy.
import { readFileSync, statSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CHECKOUT, parse, ts } from './source.mjs';

// The extensions a relative import may leave out, as a bundler resolves it.
const EXTENSIONS = ['', '.ts', '.mts', '.cts', '.js', '.mjs', '.cjs', '.json'];

// A value the check cannot read, such as a package's export: equal only to the same name.
export class Unknown {
  constructor(name) {
    this.name = name;
  }
}

// A value of a config, the lines of the edited file that write it or bring it from another
// file, and whether the edited file writes it.
export function held(value, lines = [], own = false) {
  return { value, lines, own };
}

export function isObject(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    !(value instanceof Unknown)
  );
}

// The held values a setting lists: its items, or the setting itself when it is not a list.
export function items(setting) {
  if (!setting) return [];
  return Array.isArray(setting.value) ? setting.value : [setting];
}

export function at(setting, ...keys) {
  let found = setting;
  for (const key of keys) found = isObject(found?.value) ? found.value[key] : undefined;
  return found;
}

// A value's text, which two values share only when the tool reads them the same.
export function canonical(setting) {
  const { value } = setting;
  if (value instanceof Unknown) return `?${value.name}`;
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (isObject(value)) {
    const keys = Object.keys(value).sort();
    return `{${keys.map((key) => `${key}:${canonical(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

// The branch a reading takes, and the most branches of any condition or function read so far.
let branch = 0;
let widest = 1;

// Each reading of the configs `reads` return: the k-th reading takes the k-th branch of each
// condition and the k-th return of each function, or its last, so that each branch is judged as
// its own value. All take the same branch in a reading, so a branch before and after the edit
// pair up.
export function branchReadings(reads) {
  const found = reads.map(() => []);
  widest = 1;
  for (branch = 0; branch < widest; branch += 1) {
    reads.forEach((read, index) => found[index].push(read()));
  }
  branch = 0;
  return found;
}

export function chosen(branches) {
  widest = Math.max(widest, branches.length);
  return branches[Math.min(branch, branches.length - 1)];
}

// The lines of the edited file that the values of these configs were read from.
export function readLines(configs) {
  return new Set(configs.flatMap(valueLines));
}

function valueLines(setting) {
  if (Array.isArray(setting?.value)) return setting.value.flatMap(valueLines);
  if (isObject(setting?.value)) return Object.values(setting.value).flatMap(valueLines);
  return setting ? setting.lines : [];
}

// What the tool loads from a file: the default export of a script, or the root of a JSON file. A
// call's value is its arguments put together, as defineConfig and mergeConfig do: in an ESLint
// config they form a list of entries, and elsewhere objects merge and lists join. A file read
// through an import has its own imports left unknown, so a base's plugins are never read.
export function configOf(rel, file, { entries = false } = {}) {
  const root = rootOf(file);
  if (!root) return null;
  return valueOf(scopeOf(file, rel, file.statements, { own: true, entries }), root);
}

// The config of a file in the checkout, or null when there is none.
export function configAt(rel) {
  const found = onDisk(rel);
  const file = found && parsed(found);
  return file ? configOf(found, file) : null;
}

// A tsconfig with what it extends: each base's settings, under the file's own. compilerOptions
// merge option by option, and any other setting replaces the base's whole. A base's paths are
// relative to the base, as TypeScript reads them.
export function tsconfigOf(rel, file) {
  return extended(rel, configOf(rel, file), new Set([rel]));
}

function extended(rel, config, seen) {
  if (!isObject(config?.value)) return config;
  const bases = items(config.value.extends)
    .filter((each) => typeof each.value === 'string' && each.value.startsWith('.'))
    .map((each) => {
      const base = onDisk(posix.join(posix.dirname(rel), each.value));
      if (!base || seen.has(base)) return null;
      const read = extended(base, configAt(base), new Set([...seen, base]));
      const from = posix.relative(posix.dirname(rel), posix.dirname(base));
      return rebased(relocated(read, from), each.lines);
    });
  return [...bases.filter(Boolean), config].reduce((merged, each) => {
    const value = { ...merged.value, ...each.value };
    const options = [merged, each].map((one) => at(one, 'compilerOptions')?.value ?? {});
    value.compilerOptions = held(Object.assign({}, ...options), config.lines, true);
    return held(value, config.lines, true);
  });
}

function relocated(config, from) {
  if (!from || !isObject(config?.value)) return config;
  const value = { ...config.value };
  for (const key of ['include', 'exclude', 'files'].filter((each) => value[each])) {
    const paths = items(value[key]).map((each) =>
      typeof each.value === 'string' ? { ...each, value: posix.join(from, each.value) } : each,
    );
    value[key] = { ...value[key], value: paths };
  }
  return { ...config, value };
}

function rootOf(file) {
  if (ts.isJsonSourceFile(file)) return file.statements[0]?.expression ?? null;
  return exported(file, 'default');
}

// The node a file exports under a name: an expression, a function, or the name of a const or
// function in `export { config as default }`.
function exported(file, name) {
  for (const statement of file.statements) {
    if (name === 'default' && ts.isExportAssignment(statement)) return statement.expression;
    if (name === 'default' && isModuleExports(statement)) return statement.expression.right;
    if (ts.isFunctionDeclaration(statement) && hasModifier(statement, 'ExportKeyword')) {
      const as = hasModifier(statement, 'DefaultKeyword') ? 'default' : statement.name?.text;
      if (as === name) return statement;
    }
    if (ts.isVariableStatement(statement) && hasModifier(statement, 'ExportKeyword')) {
      const found = statement.declarationList.declarations.find((each) => each.name.text === name);
      if (found) return found.initializer;
    }
    if (ts.isExportDeclaration(statement) && !statement.moduleSpecifier) {
      const elements = statement.exportClause?.elements ?? [];
      const found = elements.find((each) => each.name.text === name);
      if (found) return found.propertyName ?? found.name;
    }
  }
  return null;
}

function isModuleExports(statement) {
  return (
    ts.isExpressionStatement(statement) &&
    ts.isBinaryExpression(statement.expression) &&
    statement.expression.left.getText() === 'module.exports'
  );
}

function hasModifier(statement, kind) {
  return (statement.modifiers ?? []).some((each) => each.kind === ts.SyntaxKind[kind]);
}

// The names a file or a function body declares, and the scope it sits in.
function scopeOf(file, rel, statements, { own, entries, parent = null }) {
  const scope = { file, rel, own, entries, parent, names: new Map(), imports: new Map() };
  for (const statement of statements) {
    if (ts.isImportDeclaration(statement)) {
      const from = statement.moduleSpecifier.text;
      const clause = statement.importClause;
      if (clause?.name) scope.imports.set(clause.name.text, [from, 'default']);
      for (const each of clause?.namedBindings?.elements ?? []) {
        scope.imports.set(each.name.text, [from, (each.propertyName ?? each.name).text]);
      }
    } else if (ts.isVariableStatement(statement)) {
      for (const each of statement.declarationList.declarations) {
        if (ts.isIdentifier(each.name) && each.initializer) {
          scope.names.set(each.name.text, each.initializer);
        }
      }
    } else if (ts.isFunctionDeclaration(statement) && statement.name) {
      scope.names.set(statement.name.text, statement);
    }
  }
  return scope;
}

function valueOf(scope, node) {
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isAwaitExpression(node)
  ) {
    return valueOf(scope, node.expression);
  }
  if (ts.isStringLiteralLike(node)) return heldAt(scope, node, node.text);
  if (ts.isNumericLiteral(node)) return heldAt(scope, node, Number(node.text));
  if (node.kind === ts.SyntaxKind.TrueKeyword) return heldAt(scope, node, true);
  if (node.kind === ts.SyntaxKind.FalseKeyword) return heldAt(scope, node, false);
  if (ts.isArrayLiteralExpression(node)) {
    return heldAt(
      scope,
      node,
      node.elements.flatMap((item) => listed(scope, item)),
    );
  }
  if (ts.isObjectLiteralExpression(node)) return heldAt(scope, node, propertiesOf(scope, node));
  if (ts.isIdentifier(node))
    return named(scope, node) ?? heldAt(scope, node, new Unknown(node.text));
  if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
    return member(scope, node);
  }
  if (ts.isCallExpression(node)) return called(scope, node);
  if (ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isFunctionDeclaration(node)) {
    return returned(scope, node);
  }
  if (ts.isConditionalExpression(node))
    return valueOf(scope, chosen([node.whenTrue, node.whenFalse]));
  return heldAt(scope, node, new Unknown(node.getText(scope.file)));
}

function heldAt(scope, node, value) {
  return held(value, scope.own ? linesOf(scope.file, node) : [], scope.own);
}

// The items an element adds to a list: a spread adds those of the list it spreads.
function listed(scope, item) {
  if (!ts.isSpreadElement(item)) return [valueOf(scope, item)];
  const spread = valueOf(scope, item.expression);
  return Array.isArray(spread.value) ? spread.value : [spread];
}

function propertiesOf(scope, node) {
  const object = {};
  for (const property of node.properties) {
    if (ts.isSpreadAssignment(property)) {
      const spread = valueOf(scope, property.expression);
      if (isObject(spread.value)) Object.assign(object, spread.value);
      else object[`...${canonical(spread)}`] = spread;
    } else if (ts.isPropertyAssignment(property)) {
      const value = valueOf(scope, property.initializer);
      object[keyOf(scope, property.name)] = wholeProperty(scope, property, value);
    } else if (ts.isShorthandPropertyAssignment(property)) {
      object[property.name.text] = wholeProperty(scope, property, valueOf(scope, property.name));
    }
  }
  return object;
}

// A property's value, with the lines of the whole property in the edited file.
function wholeProperty(scope, property, value) {
  return scope.own ? { ...value, lines: linesOf(scope.file, property) } : value;
}

function keyOf(scope, name) {
  const key = ts.isComputedPropertyName(name) ? name.expression : name;
  return ts.isStringLiteralLike(key) || ts.isIdentifier(key) ? key.text : key.getText(scope.file);
}

// A name's value: a const or function of the file or the function it sits in, or an import.
function named(scope, identifier) {
  for (let found = scope; found; found = found.parent) {
    if (found.names.has(identifier.text)) {
      return following(found.names.get(identifier.text), () =>
        valueOf(found, found.names.get(identifier.text)),
      );
    }
    if (found.imports.has(identifier.text)) {
      const [from, name] = found.imports.get(identifier.text);
      return imported(found, identifier, from, name);
    }
  }
  return null;
}

function imported(scope, node, from, name) {
  const lines = scope.own ? linesOf(scope.file, node) : [];
  const rel =
    from.startsWith('.') && scope.own ? onDisk(posix.join(posix.dirname(scope.rel), from)) : null;
  const file = rel && parsed(rel);
  const target = file && exported(file, name);
  if (!target) return held(new Unknown(`${from}#${name}`), lines, false);
  const base = scopeOf(file, rel, file.statements, { own: false, entries: scope.entries });
  return rebased(valueOf(base, target), lines);
}

function member(scope, node) {
  const object = valueOf(scope, node.expression);
  const key = keyOf(
    scope,
    ts.isPropertyAccessExpression(node) ? node.name : node.argumentExpression,
  );
  const found =
    isObject(object.value) || Array.isArray(object.value) ? object.value[key] : undefined;
  if (found) return found;
  const lines = scope.own ? linesOf(scope.file, node) : [];
  const name =
    object.value instanceof Unknown ? `${object.value.name}.${key}` : node.getText(scope.file);
  return held(new Unknown(name), lines, object.own);
}

// A call to a function the file writes is what it returns, and ESLint's globalIgnores is an entry
// of global ignores; any other call puts its arguments together, as defineConfig and mergeConfig
// do.
function called(scope, node) {
  if (ts.isIdentifier(node.expression)) {
    const callee = declared(scope, node.expression.text);
    if (callee && isFunction(callee.node)) {
      return following(callee.node, () => returned(callee.scope, callee.node));
    }
    if (importedName(scope, node.expression.text) === 'globalIgnores' && node.arguments[0]) {
      const ignores = valueOf(scope, node.arguments[0]);
      return held({ ignores }, scope.own ? linesOf(scope.file, node) : [], scope.own);
    }
  }
  const values = node.arguments.flatMap((each) => listed(scope, each));
  return combined(scope, node, values, scope.entries);
}

function importedName(scope, name) {
  for (let found = scope; found; found = found.parent) {
    if (found.imports.has(name)) return found.imports.get(name)[1];
  }
  return null;
}

// The declarations being read, so that one that refers to itself reads as unknown.
const reading = new Set();

function following(declaration, read) {
  if (reading.has(declaration)) return held(new Unknown(declaration.getText()));
  reading.add(declaration);
  try {
    return read();
  } finally {
    reading.delete(declaration);
  }
}

function declared(scope, name) {
  for (let found = scope; found; found = found.parent) {
    if (found.names.has(name)) return { scope: found, node: found.names.get(name) };
  }
  return null;
}

function isFunction(node) {
  return (
    ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isFunctionDeclaration(node)
  );
}

// What a function returns: its expression body, or a return of its body, which each reading takes
// in turn.
function returned(scope, node) {
  if (!node.body) return held(new Unknown('function'), [], scope.own);
  if (!ts.isBlock(node.body)) return valueOf(scope, node.body);
  const statements = [...statementsIn(node.body)];
  const inner = scopeOf(scope.file, scope.rel, statements, { ...scope, parent: scope });
  const returns = statements.filter((each) => ts.isReturnStatement(each) && each.expression);
  if (returns.length === 0) return held(new Unknown('function'), [], scope.own);
  return valueOf(inner, chosen(returns).expression);
}

// The statements of a block and of the blocks in it, outside the functions and classes in it.
function* statementsIn(node) {
  for (const child of node.getChildren()) {
    if (ts.isFunctionLike(child) || ts.isClassLike(child)) continue;
    if (ts.isStatement(child)) yield child;
    yield* statementsIn(child);
  }
}

// Values put together: in an ESLint config one list of entries; elsewhere objects merged and
// lists joined, as Vite's mergeConfig does.
function combined(scope, node, values, asEntries) {
  const lines = scope.own ? linesOf(scope.file, node) : [];
  if (asEntries) {
    const entries = values.flatMap((each) => (Array.isArray(each.value) ? each.value : [each]));
    return held(entries, lines, scope.own);
  }
  const parts = values.filter((each) => isObject(each.value) || Array.isArray(each.value));
  if (parts.length === 0)
    return values.length === 1 ? values[0] : held(new Unknown('call'), lines, scope.own);
  return { ...parts.reduce(merge), lines };
}

function merge(one, other) {
  if (!one || !other) return one ?? other;
  if (Array.isArray(one.value) && Array.isArray(other.value)) {
    return held([...one.value, ...other.value], other.lines, other.own);
  }
  if (!isObject(one.value) || !isObject(other.value)) return other;
  const value = { ...one.value };
  for (const [key, each] of Object.entries(other.value)) value[key] = merge(value[key], each);
  return held(value, other.lines, other.own);
}

// A value from another file, with the lines of the edited file that bring it.
function rebased(setting, lines) {
  if (!setting) return setting;
  let { value } = setting;
  if (Array.isArray(value)) value = value.map((each) => rebased(each, lines));
  else if (isObject(value)) {
    value = Object.fromEntries(
      Object.entries(value).map(([key, each]) => [key, rebased(each, lines)]),
    );
  }
  return held(value, lines, false);
}

function linesOf(file, node) {
  const first = file.getLineAndCharacterOfPosition(node.getStart(file)).line;
  const last = file.getLineAndCharacterOfPosition(node.getEnd()).line;
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

// The path of a file the checkout holds, with the extension an import may leave out.
function onDisk(rel) {
  const found = EXTENSIONS.map((extension) => posix.normalize(rel + extension)).find((each) =>
    statSync(fileURLToPath(new URL(each, CHECKOUT)), { throwIfNoEntry: false })?.isFile(),
  );
  return found ?? null;
}

const files = new Map();

function parsed(rel) {
  if (!files.has(rel)) {
    const text = readFileSync(fileURLToPath(new URL(rel, CHECKOUT)), 'utf8');
    files.set(rel, parse(rel, text.split('\n'))?.file ?? null);
  }
  return files.get(rel);
}
