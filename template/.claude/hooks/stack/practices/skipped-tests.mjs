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
const SKIPS = new Set(['skip', 'skipIf', 'runIf', 'todo', 'fails', 'only', 'fixme', 'fail']);
// The skips whose call takes a description: Playwright's, and Vitest's on a test's context.
const DESCRIBED = new Set(['skip', 'fixme', 'fail']);
const OPTIONS = new Set(['skip', 'only', 'todo', 'fails']);

// The roles a name or an expression holds. A test's context is a parameter of a function the file
// passes to a runner; a skip is one taken by its name from a runner or a context.
const runner = (unit) => ({ runner: unit });
const NAMESPACE = { namespace: true };
const context = (unit) => ({ context: unit });
const skipOf = (unit, name) => ({ skip: name, of: unit });

// Each skip: its kind, the unit its runner resolves to and the skip's name; the node whose line
// holds it; and its description, where the tool reads one, or null.
export function* skippedTests(file) {
  const nodes = nodesOf(file);
  const roleOf = rolesIn(nodes);
  for (const node of nodes) {
    if (ts.isPropertyAccessExpression(node) && SKIPS.has(node.name.text)) {
      const unit = unitOf(roleOf(node.expression));
      if (unit) yield calledSkip(unit, node.name.text, node.name, callOf(node));
    } else if (ts.isCallExpression(node)) {
      const role = roleOf(node.expression);
      if (role?.skip) yield calledSkip(role.of, role.skip, node.expression, node);
      if (role?.runner) yield* optionSkips(node, role.runner);
    }
  }
}

// Every node of the code. forEachChild leaves out the JSDoc comments, whose types parse as nodes.
function nodesOf(file) {
  const found = [];
  const visit = (node) => {
    found.push(node);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

function unitOf(role) {
  return role?.runner ?? role?.context ?? null;
}

// The call a skip's name is called by, as `test.skip` is in `test.skip()`, or null.
function callOf(name) {
  const { parent } = name;
  return ts.isCallExpression(parent) && parent.expression === name ? parent : null;
}

function calledSkip(unit, name, at, call) {
  const reads = call !== null && DESCRIBED.has(name) && !hasTitle(call);
  return { kind: `${unit}.${name}`, at, description: reads ? described(call, unit) : null };
}

// A call that registers a test names it first, so its string is a title, never a description.
function hasTitle(call) {
  const [first, ...rest] = call.arguments;
  return first !== undefined && isTitle(first) && rest.length > 0;
}

// Playwright reads a step's description in its second argument only. Playwright's other skips and
// Vitest's read the first when it is alone, and the second after a condition.
function described(call, unit) {
  const [first, second] = call.arguments;
  const words = unit === 'step' || call.arguments.length > 1 ? second : first;
  return {
    text: stringOf(words),
    written: `${call.expression.getText()}(<condition>, '<reason>')`,
  };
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
      description: {
        text: stringOf(words),
        written: `{ type: '${type.text}', description: '<reason>' }`,
      },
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

// The role of an expression of the file, each worked out once. A parameter holds its name only
// inside its own function. Every other declaration of a name counts wherever the name appears, so
// a name that one declaration makes a runner reads as one.
function rolesIn(nodes) {
  const declared = Map.groupBy(nodes.filter(declaresForTheFile), (node) => node.name.text);
  const registering = new Set(nodes.filter(registersATest).map((call) => rootOf(call.expression)));
  const ofName = new Map();
  const ofNode = new Map();

  const roleOf = (node) => {
    if (!ofNode.has(node)) {
      ofNode.set(node, null);
      ofNode.set(node, expressionRole(node));
    }
    return ofNode.get(node);
  };

  const expressionRole = (node) => {
    if (ts.isIdentifier(node)) return identifierRole(node);
    if (ts.isCallExpression(node)) return calledRole(roleOf(node.expression));
    if (!ts.isPropertyAccessExpression(node)) return null;
    return propertyRole(roleOf(node.expression), node.name.text);
  };

  // A runner's name stays a runner unless the file makes it another runner.
  const identifierRole = (identifier) => {
    const parameter = parameterNamed(identifier);
    const held = parameter ? declarationRole(parameter) : nameRole(identifier.text);
    const global = RUNNERS.get(identifier.text);
    return held?.runner || global === undefined ? held : runner(global);
  };

  const nameRole = (name) => {
    if (!ofName.has(name)) {
      ofName.set(name, null);
      const roles = (declared.get(name) ?? []).map(declarationRole);
      ofName.set(name, roles.find(Boolean) ?? null);
    }
    return ofName.get(name);
  };

  const declarationRole = (node) => {
    if (ts.isImportSpecifier(node)) {
      return runnerNamed((node.propertyName ?? node.name).text) ?? unknownImport(node);
    }
    if (ts.isNamespaceImport(node)) return NAMESPACE;
    if (ts.isImportClause(node)) {
      return moduleOf(node) === '@playwright/test' ? runner('test') : unknownImport(node);
    }
    if (ts.isVariableDeclaration(node)) return node.initializer ? roleOf(node.initializer) : null;
    if (ts.isBindingElement(node)) return bindingRole(node);
    if (ts.isParameter(node)) return parameterRole(node);
    return null;
  };

  // A name the reader cannot see into, imported from another module under a name no runner has,
  // counts as a runner once the file registers a test with it.
  const unknownImport = (node) =>
    !TOOLS.has(moduleOf(node)) && registering.has(node.name.text) ? runner('test') : null;

  const bindingRole = (binding) => {
    const key = textOf(binding.propertyName ?? binding.name);
    const whole = declarationRole(binding.parent.parent);
    const unit = unitOf(whole);
    return unit && SKIPS.has(key) ? skipOf(unit, key) : propertyRole(whole, key);
  };

  // A function the file passes to a runner, as a test, a suite, a hook, a step or a fixture, runs
  // in a test, so its parameters hold the test's context. Vitest calls the function of `each` with
  // the cases alone, and that of `for` with the case first.
  const parameterRole = (parameter) => {
    const fn = parameter.parent;
    const call = passedTo(fn);
    const unit = call && roleOf(call.expression)?.runner;
    if (!unit) return null;
    const cases = casesOf(call.expression);
    if (cases === 'each' || (cases === 'for' && fn.parameters[0] === parameter)) return null;
    return context(unit === 'step' ? 'step' : 'test');
  };

  return roleOf;
}

// A property of a runner: a runner in a namespace, another runner, or the same runner.
function propertyRole(role, key) {
  if (role?.namespace) return runnerNamed(key);
  if (!role?.runner) return null;
  return runner(OTHER_RUNNERS.get(key) ?? role.runner);
}

// A call on a runner gives the runner, as `extend`, `each`, `for`, `skipIf` and `info` do.
function calledRole(role) {
  return role?.runner ? role : null;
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

// `each` for it.each(cases), `for` for it.for(cases).
function casesOf(callee) {
  if (!ts.isCallExpression(callee) || !ts.isPropertyAccessExpression(callee.expression)) {
    return null;
  }
  return callee.expression.name.text;
}

// A call with a title and a function, as a test or a suite is registered.
function registersATest(node) {
  if (!ts.isCallExpression(node)) return false;
  const last = node.arguments.at(-1);
  return (
    hasTitle(node) &&
    last !== undefined &&
    (ts.isArrowFunction(last) || ts.isFunctionExpression(last))
  );
}

function isTitle(argument) {
  return ts.isStringLiteralLike(argument) || ts.isTemplateExpression(argument);
}

// `authed` in authed.fixme(...) and in authed.extend({})(...).
function rootOf(expression) {
  let at = expression;
  while (ts.isPropertyAccessExpression(at) || ts.isCallExpression(at)) at = at.expression;
  return ts.isIdentifier(at) ? at.text : '';
}
