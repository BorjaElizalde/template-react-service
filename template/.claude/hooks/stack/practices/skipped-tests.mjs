// From the react-service template: change the template, not this copy.
// What Vitest 4 and Playwright read as a skipped, focused or failing test, as their own source
// reads it: a skip's name on a runner, a skip called on a test's context, a test's options, and a
// Playwright annotation. Names are followed within the one file.
import { ts } from './source.mjs';

// What a name holds when the file makes it nothing else: a test, a suite, a benchmark, or a Vitest
// hook, whose function runs in a test. Vitest's globals give all of them but `bench` with no import.
const RUNNERS = new Map([
  ['it', 'test'],
  ['test', 'test'],
  ['describe', 'describe'],
  ['suite', 'describe'],
  ['bench', 'bench'],
  ['beforeEach', 'test'],
  ['afterEach', 'test'],
  ['beforeAll', 'test'],
  ['afterAll', 'test'],
  ['aroundEach', 'test'],
  ['aroundAll', 'test'],
]);
// A property of a runner is the same runner, but for these.
const OTHER_RUNNERS = new Map([
  ['describe', 'describe'],
  ['suite', 'describe'],
  ['step', 'step'],
]);
// The modules whose exports the reader knows.
const TOOLS = new Set(['vitest', '@playwright/test']);
// The names Vitest and Playwright read as test files by default, in any folder.
const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/;
const SKIPS = new Set(['skip', 'skipIf', 'runIf', 'todo', 'fails', 'only', 'fixme', 'fail']);
// The skips a test's context has, as methods: Vitest's `skip`, and Playwright's on `testInfo` and
// a step. Playwright's test runner reads a description in these too.
const DESCRIBED = new Set(['skip', 'fixme', 'fail']);
const NO_SKIPS = new Set();
const OPTIONS = new Set(['skip', 'only', 'todo', 'fails']);

// The roles a name or an expression holds. A test's context is a parameter of a function the file
// passes to a runner, or Playwright's `test.info()`; a skip is one taken by its name from a runner
// or a context.
const runner = (unit) => ({ runner: unit });
const NAMESPACE = { namespace: true };
const context = (unit) => ({ context: unit });
const skipFrom = (role, name) => ({ skip: name, from: role });

// Each skip: its kind, the unit its runner or context resolves to and the skip's name; the node
// whose line holds it; and its description where the tool reads one, else null.
export function* skippedTests(file) {
  const nodes = nodesFrom(file);
  const names = namesIn(nodes, TEST_FILE.test(file.fileName));
  for (const node of nodes) {
    if (ts.isPropertyAccessExpression(node)) {
      const from = roleOf(names, node.expression);
      const call = callOf(node);
      // A context's skip is a method, so it skips only when called.
      if (skipsOf(from).has(node.name.text) && (from.runner || call)) {
        yield skipOn(from, node.name.text, node.name, call);
      }
    } else if (ts.isCallExpression(node)) {
      const role = roleOf(names, node.expression);
      if (role?.skip) yield skipOn(role.from, role.skip, node.expression, node);
      if (role?.runner) yield* optionSkips(node, role.runner);
    }
  }
}

// A node with every node under it. forEachChild leaves out the JSDoc comments, whose types parse as
// nodes, and stops at the first child for which its callback returns a value.
function nodesFrom(node) {
  const children = [];
  ts.forEachChild(node, (child) => {
    children.push(child);
  });
  return [node, ...children.flatMap(nodesFrom)];
}

function skipsOf(role) {
  if (role?.runner) return SKIPS;
  return role?.context ? DESCRIBED : NO_SKIPS;
}

// The call a skip's name is called by, as `test.skip` is in `test.skip()`, or null.
function callOf(name) {
  const { parent } = name;
  return ts.isCallExpression(parent) && parent.expression === name ? parent : null;
}

function skipOn(from, name, at, call) {
  const unit = from.runner ?? from.context;
  return { kind: `${unit}.${name}`, at, description: descriptionOf(from, name, call) };
}

// A test's context reads a description in its skip's call: a lone string, or the second argument
// after a condition, but a step's only there. A test runner reads one only after a condition, in a
// call that registers no test, since Vitest reads a lone string as a test's title. A suite, a
// benchmark and a step runner read none.
function descriptionOf(from, name, call) {
  if (call === null || !DESCRIBED.has(name)) return null;
  if (from.runner && (from.runner !== 'test' || registers(call))) return null;
  const [first, second] = call.arguments;
  const lone = from.context === 'test' && call.arguments.length === 1;
  return { text: stringOf(lone ? first : second), callee: call.expression.getText() };
}

// A call registers a test when a title comes first with more after it, or a function follows the
// first argument.
function registers(call) {
  const [first, ...rest] = call.arguments;
  return (first !== undefined && isTitle(first) && rest.length > 0) || rest.some(isFunction);
}

// An option set, other than to false, in the object a runner's call takes after a test's name, and
// an annotation. An object passed first is no test's options, as the fixtures of `extend` are not.
function* optionSkips(call, unit) {
  for (const options of call.arguments.slice(1).filter(ts.isObjectLiteralExpression)) {
    for (const property of options.properties) {
      const name = keyOf(property);
      if (OPTIONS.has(name) && property.initializer?.kind !== ts.SyntaxKind.FalseKeyword) {
        yield { kind: `${unit}.${name}`, at: property.name, description: null };
      } else if (name === 'annotation' && ts.isPropertyAssignment(property)) {
        yield* annotationSkips(property.initializer, unit);
      }
    }
  }
}

// Playwright takes one annotation or a list, and reads its description into the report.
function* annotationSkips(value, unit) {
  const annotations = ts.isArrayLiteralExpression(value) ? value.elements : [value];
  for (const annotation of annotations.filter(ts.isObjectLiteralExpression)) {
    const type = valueOf(annotation, 'type');
    if (type === undefined || !ts.isStringLiteralLike(type) || !DESCRIBED.has(type.text)) continue;
    const words = valueOf(annotation, 'description');
    yield {
      kind: `${unit}.${type.text}`,
      at: type,
      description: { text: stringOf(words), type: type.text },
    };
  }
}

// The words of an argument or a field written as one string; the reader builds no other.
function stringOf(node) {
  return node !== undefined && ts.isStringLiteralLike(node) ? node.text : '';
}

function valueOf(object, key) {
  const found = object.properties.find((each) => keyOf(each) === key);
  return found && ts.isPropertyAssignment(found) ? found.initializer : undefined;
}

function keyOf(property) {
  return textOf(property.name);
}

// The text of a name written as a word or a string; a computed name has none.
function textOf(name) {
  return name !== undefined && (ts.isIdentifier(name) || ts.isStringLiteral(name)) ? name.text : '';
}

// The names the file declares and those its tests are registered by, with the role of each name and
// expression once it is worked out.
function namesIn(nodes, inTestFile) {
  const registered = inTestFile ? nodes.filter(registersATest) : [];
  return {
    declared: Map.groupBy(nodes.filter(declaresForTheFile), (node) => node.name.text),
    registering: new Set(registered.map((call) => call.expression.text)),
    ofName: new Map(),
    ofNode: new Map(),
  };
}

// The role of an expression of the file. A parameter holds its name only inside its own function.
// Every other declaration of a name counts wherever the name appears, so a name that one
// declaration makes a runner reads as one.
function roleOf(names, node) {
  if (!names.ofNode.has(node)) {
    names.ofNode.set(node, null);
    names.ofNode.set(node, expressionRole(names, node));
  }
  return names.ofNode.get(node);
}

function expressionRole(names, node) {
  if (ts.isIdentifier(node)) return identifierRole(names, node);
  if (ts.isCallExpression(node)) return calledRole(node, roleOf(names, node.expression));
  if (!ts.isPropertyAccessExpression(node)) return null;
  return propertyRole(roleOf(names, node.expression), node.name.text);
}

// A runner's name stays a runner unless the file makes it another runner.
function identifierRole(names, identifier) {
  const parameter = parameterNamed(identifier);
  const held = parameter ? declarationRole(names, parameter) : nameRole(names, identifier.text);
  const global = RUNNERS.get(identifier.text);
  return held?.runner || global === undefined ? held : runner(global);
}

function nameRole(names, name) {
  if (!names.ofName.has(name)) {
    names.ofName.set(name, null);
    const roles = (names.declared.get(name) ?? []).map((node) => declarationRole(names, node));
    names.ofName.set(name, roles.find(Boolean) ?? null);
  }
  return names.ofName.get(name);
}

function declarationRole(names, node) {
  if (ts.isImportSpecifier(node)) {
    return runnerNamed((node.propertyName ?? node.name).text) ?? unknownImport(names, node);
  }
  if (ts.isNamespaceImport(node)) return NAMESPACE;
  if (ts.isImportClause(node)) {
    return moduleOf(node) === '@playwright/test' ? runner('test') : unknownImport(names, node);
  }
  if (ts.isVariableDeclaration(node)) {
    return node.initializer ? roleOf(names, node.initializer) : null;
  }
  if (ts.isBindingElement(node)) return bindingRole(names, node);
  if (ts.isParameter(node)) return parameterRole(names, node);
  return null;
}

// A name the reader cannot see into, imported from another module under a name no runner has,
// counts as a runner once a test file calls it to register a test. Application code calls names,
// and their methods, with a string and a function too.
function unknownImport(names, node) {
  return !TOOLS.has(moduleOf(node)) && names.registering.has(node.name.text)
    ? runner('test')
    : null;
}

function bindingRole(names, binding) {
  const key = textOf(binding.propertyName ?? binding.name);
  const whole = declarationRole(names, binding.parent.parent);
  return skipsOf(whole).has(key) ? skipFrom(whole, key) : propertyRole(whole, key);
}

// A function the file passes to a test, a hook, a step or a fixture runs in a test, so its
// parameters hold the test's or the step's context. Vitest passes a suite's function the test
// runner, a benchmark's nothing, the function of `each` the cases alone, and that of `for` the
// case first.
function parameterRole(names, parameter) {
  const fn = parameter.parent;
  const call = passedTo(fn);
  const unit = call && roleOf(names, call.expression)?.runner;
  if (!unit || unit === 'bench') return null;
  const cases = ts.isCallExpression(call.expression) ? calledName(call.expression) : '';
  if (cases === 'each' || (cases === 'for' && fn.parameters[0] === parameter)) return null;
  return unit === 'describe' ? runner('test') : context(unit);
}

// A property of a runner: a runner in a namespace, another runner, or the same runner.
function propertyRole(role, key) {
  if (role?.namespace) return runnerNamed(key);
  if (!role?.runner) return null;
  return runner(OTHER_RUNNERS.get(key) ?? role.runner);
}

// A call on a runner gives the runner, as `extend`, `each`, `for` and `skipIf` do, but Playwright's
// `info()` gives the running test's context.
function calledRole(call, role) {
  if (!role?.runner) return null;
  return calledName(call) === 'info' ? context('test') : role;
}

// `each` in it.each(cases), or nothing in it(...).
function calledName(call) {
  return ts.isPropertyAccessExpression(call.expression) ? call.expression.name.text : '';
}

function runnerNamed(name) {
  return RUNNERS.has(name) ? runner(RUNNERS.get(name)) : null;
}

function declaresForTheFile(node) {
  const named =
    ts.isImportSpecifier(node) ||
    ts.isNamespaceImport(node) ||
    ts.isImportClause(node) ||
    ((ts.isVariableDeclaration(node) || ts.isBindingElement(node)) && !inParameters(node));
  return named && node.name !== undefined && ts.isIdentifier(node.name);
}

function inParameters(node) {
  let at = node;
  while (ts.isBindingElement(at) || ts.isObjectBindingPattern(at) || ts.isArrayBindingPattern(at)) {
    at = at.parent;
  }
  return ts.isParameter(at);
}

// The parameter of an enclosing function that declares the identifier's name, or null.
function parameterNamed(identifier) {
  for (let at = identifier.parent; at !== undefined; at = at.parent) {
    if (!ts.isFunctionLike(at)) continue;
    const found = at.parameters
      .flatMap(bindingsOf)
      .find((each) => each.name.text === identifier.text);
    if (found) return found;
  }
  return null;
}

function bindingsOf(declaration) {
  const { name } = declaration;
  if (ts.isIdentifier(name)) return [declaration];
  if (ts.isObjectBindingPattern(name) || ts.isArrayBindingPattern(name)) {
    return name.elements.filter(ts.isBindingElement).flatMap(bindingsOf);
  }
  return [];
}

function moduleOf(node) {
  let at = node;
  while (!ts.isImportDeclaration(at)) at = at.parent;
  return textOf(at.moduleSpecifier);
}

// The call a function is passed to: as an argument, or as a fixture in an object or a tuple.
function passedTo(fn) {
  if (!ts.isArrowFunction(fn) && !ts.isFunctionExpression(fn)) return null;
  let at = fn;
  if (ts.isArrayLiteralExpression(at.parent)) at = at.parent;
  if (ts.isPropertyAssignment(at.parent)) at = at.parent.parent;
  const call = at.parent;
  return ts.isCallExpression(call) && call.arguments.includes(at) ? call : null;
}

// A call of a name with a title first and a function last, as a test is registered.
function registersATest(node) {
  if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression)) return false;
  const [first] = node.arguments;
  return node.arguments.length > 1 && isTitle(first) && isFunction(node.arguments.at(-1));
}

function isTitle(argument) {
  return ts.isStringLiteralLike(argument) || ts.isTemplateExpression(argument);
}

function isFunction(argument) {
  return ts.isArrowFunction(argument) || ts.isFunctionExpression(argument);
}
