// From the react-service template: change the template, not this copy.
// The react-service ESLint plugin: the rules eslint.base.js turns on beside the published ones.
import { isBuiltin } from 'node:module';

const IMPORT =
  ":matches(ImportDeclaration, ExportNamedDeclaration, ExportAllDeclaration, ImportExpression):matches([source.type='Literal'], [source.expressions.length=0])";

// A dynamic import may name its module in backticks.
const sourceOf = ({ source }) =>
  source.type === 'TemplateLiteral' ? source.quasis[0].value.cooked : String(source.value);

const isType = (node) => node.importKind === 'type' || node.exportKind === 'type';

// Such an import gives the code no value, but verbatimModuleSyntax makes the build load its module.
const importsOnlyTypes = (node) =>
  isType(node) || (node.specifiers?.length > 0 && node.specifiers.every(isType));

const reactService = {
  rules: {
    // User-facing copy belongs in a locale catalog. eslint.base.js leaves this rule off: a project
    // turns it on per surface in its eslint.config.js, so a surface whose copy has moved to a
    // catalog cannot go back, and no other surface must move in the same change. Accessible-name
    // props count as copy because screen-reader users need the same locale guarantee as visible
    // text. The properNouns option lists the words that stay literal in every locale.
    'no-literal-string': {
      meta: {
        type: 'problem',
        docs: {
          description:
            'User-facing copy must come from an i18n messages catalog, not a JSX literal or copy-prop string',
        },
        schema: [
          {
            type: 'object',
            properties: { properNouns: { type: 'array', items: { type: 'string' } } },
            additionalProperties: false,
          },
        ],
        messages: {
          literal:
            'Hardcoded user-facing copy. Move it to a messages catalog and read it from there.',
        },
      },
      create(context) {
        const COPY_PROPS = new Set([
          'placeholder',
          'title',
          'label',
          'description',
          'buttonText',
          'actionLabel',
          'alt',
          'message',
          'aria-label',
          'aria-description',
          'aria-roledescription',
          'aria-valuetext',
        ]);
        const PROPER_NOUNS = new Set(context.options[0]?.properNouns);
        const isCopy = (text) => /\p{L}/u.test(text) && !PROPER_NOUNS.has(text.trim());
        return {
          JSXText(node) {
            if (node.value.trim() && isCopy(node.value)) {
              context.report({ node, messageId: 'literal' });
            }
          },
          JSXAttribute(node) {
            if (node.name.type !== 'JSXIdentifier' || !COPY_PROPS.has(node.name.name)) return;
            if (
              node.value?.type === 'Literal' &&
              typeof node.value.value === 'string' &&
              node.value.value.trim() &&
              isCopy(node.value.value)
            ) {
              context.report({ node: node.value, messageId: 'literal' });
            }
          },
        };
      },
    },
    // A *Mobile module is a viewport-exclusive arrangement. Static runtime imports belong only in
    // another mobile arrangement or in the seam that calls the canonical responsive hook.
    'mobile-import-discipline': {
      meta: {
        type: 'problem',
        docs: {
          description:
            '*Mobile modules may only be statically imported by seams (files calling useIsMobile/useIsBelowLg) or other *Mobile modules',
        },
        schema: [],
        messages: {
          mobileImport:
            "'{{source}}' is a viewport-exclusive *Mobile module. Import it from a seam (a file that calls useIsMobile()/useIsBelowLg()), another *Mobile module, or via React.lazy — not from a desktop/shared render path.",
        },
      },
      create(context) {
        const importerBase = context.filename
          .split(/[\\/]/)
          .pop()
          .replace(/\.[^.]+$/, '');
        if (importerBase.endsWith('Mobile')) return {};

        const RESPONSIVE_HOOK_SOURCE = '@shared/hooks/useIsMobile';
        const RESPONSIVE_HOOKS = new Set(['useIsMobile', 'useIsBelowLg']);
        const responsiveBindings = new Set();
        const mobileImports = [];
        let callsResponsiveHook = false;

        return {
          ImportDeclaration(node) {
            const source = String(node.source.value);
            if (source === RESPONSIVE_HOOK_SOURCE && node.importKind !== 'type') {
              for (const specifier of node.specifiers) {
                if (specifier.type !== 'ImportSpecifier' || isType(specifier)) continue;
                const imported =
                  specifier.imported.type === 'Identifier'
                    ? specifier.imported.name
                    : String(specifier.imported.value);
                if (RESPONSIVE_HOOKS.has(imported)) responsiveBindings.add(specifier.local.name);
              }
            }

            const sourceBase = source
              .split('/')
              .pop()
              .replace(/\.[^.]+$/, '');
            if (
              source !== RESPONSIVE_HOOK_SOURCE &&
              sourceBase.endsWith('Mobile') &&
              !importsOnlyTypes(node)
            ) {
              mobileImports.push(node);
            }
          },
          CallExpression(node) {
            if (node.callee.type === 'Identifier' && responsiveBindings.has(node.callee.name)) {
              callsResponsiveHook = true;
            }
          },
          'Program:exit'() {
            if (callsResponsiveHook) return;
            for (const node of mobileImports) {
              context.report({
                node,
                messageId: 'mobileImport',
                data: { source: node.source.value },
              });
            }
          },
        };
      },
    },
    // Feature-slice boundaries: src/shared is the dependency floor (never imports @features/* or
    // @app/*), a feature only imports itself and @shared, and src/app (with src/main.tsx) is the
    // composition root that imports anything and is imported by nothing below it; tests/ live
    // outside src/ and are never in scope. Type-only imports are allowed (erased at build). A
    // deliberate capability edge (e.g. settings restarting the onboarding tour) stays visible via
    // eslint-disable-next-line with a reason.
    'feature-boundaries': {
      meta: {
        type: 'problem',
        docs: {
          description:
            'src/shared may not import @features/* or @app/*; a feature may not import another feature or @app/* (type-only imports allowed)',
        },
        schema: [],
        messages: {
          sharedToFeature:
            "'{{source}}' is feature code; src/shared must stay the dependency floor. Move the shared-worthy part into @shared, or wire feature behavior at the composition root (src/app).",
          appImport:
            "'{{source}}' is the composition root; nothing below src/app imports it. Move the multi-consumer part into @shared, or have the composition root pass it down.",
          crossFeature:
            "Feature '{{importer}}' may not import from feature '{{target}}' ('{{source}}'). Move multi-consumer code to @shared (placement-by-consumption), or keep a deliberate capability edge visible with an eslint-disable and its reason.",
        },
      },
      create(context) {
        const inShared = context.filename.includes('/src/shared/');
        const featureMatch = context.filename.match(/\/src\/features\/([^/]+)\//);
        if (!inShared && !featureMatch) return {};

        const check = (node, source) => {
          if (source.startsWith('@app/')) {
            context.report({ node, messageId: 'appImport', data: { source } });
            return;
          }
          const target = /^@features\/([^/]+)/.exec(source);
          if (!target) return;
          if (inShared) {
            context.report({ node, messageId: 'sharedToFeature', data: { source } });
          } else if (target[1] !== featureMatch[1]) {
            context.report({
              node,
              messageId: 'crossFeature',
              data: { source, importer: featureMatch[1], target: target[1] },
            });
          }
        };

        return {
          [IMPORT](node) {
            if (!isType(node)) check(node, sourceOf(node));
          },
        };
      },
    },
    'no-nodejs-modules': {
      meta: {
        type: 'problem',
        docs: {
          description: "Code that runs in a browser may not import Node's own modules",
        },
        schema: [],
        messages: {
          nodeModule:
            "'{{source}}' is one of Node's own modules. src/ runs in a browser, where the build replaces it with an empty module. Use a web API, such as btoa or TextEncoder for Buffer, or crypto.subtle for node:crypto. To import an npm package of the same name, end its name with a slash, as in 'buffer/'.",
        },
      },
      create(context) {
        return {
          [IMPORT](node) {
            const source = sourceOf(node);
            if (isBuiltin(source) && !importsOnlyTypes(node)) {
              context.report({ node, messageId: 'nodeModule', data: { source } });
            }
          },
        };
      },
    },
    // Comment discipline (mechanical half): TypeScript signatures already carry parameter names
    // and types, so @param/@returns tags only restate them — a second artifact that drifts.
    // Anything real a tag says (units, edge cases) belongs in the description prose. The
    // judgment half (no narration, comments only for what code can't say) lives in the comment
    // rules in .claude/rules/ and in review — no static rule can tell a restating comment from a
    // load-bearing one.
    'comment-discipline': {
      meta: {
        type: 'suggestion',
        docs: {
          description:
            '@param/@returns JSDoc tags are banned — the TypeScript signature already says it',
        },
        schema: [],
        messages: {
          jsdocTag:
            "'@{{tag}}' restates the TypeScript signature. Delete the tag; if it carries something the signature can't (units, edge cases), fold that into the description prose.",
        },
      },
      create(context) {
        const { sourceCode } = context;
        return {
          Program() {
            for (const comment of sourceCode.getAllComments()) {
              if (comment.type !== 'Block' || !comment.value.startsWith('*')) continue;
              comment.value.split('\n').forEach((text, i) => {
                const match = /^\s*\*?\s*@(param|returns?)\b/.exec(text);
                if (!match) return;
                const line = comment.loc.start.line + i;
                context.report({
                  loc: {
                    start: { line, column: 0 },
                    end: { line, column: text.length },
                  },
                  messageId: 'jsdocTag',
                  data: { tag: match[1] },
                });
              });
            }
          },
        };
      },
    },
    // Mechanical half of the design-system rule in .claude/rules/; the judgment half (which token
    // fits, capitalization) stays prose — no rule can pick a token.
    'design-tokens': {
      meta: {
        type: 'problem',
        docs: {
          description:
            'className must use semantic tokens: no raw text sizes/weights, Tailwind palette colors, arbitrary color values, or non-base radii',
        },
        schema: [],
        messages: {
          banned:
            "'{{cls}}' bypasses the design system ({{why}}). Use the theme's semantic utilities and tokens.",
        },
      },
      create(context) {
        const RADIUS_CLASS = /^rounded(?:-|$)/;
        const ALLOWED_RADIUS =
          /^(rounded(-(t|b|l|r|tl|tr|bl|br|s|e|ss|se|es|ee))?-(base|none)|rounded-full)$/;
        const BANNED = [
          [
            /^text-(xs|sm|base|lg|[2-9]?xl)$/,
            'raw font size — use a typography utility, such as text-heading or text-body',
          ],
          [
            /^font-(thin|extralight|light|normal|medium|semibold|bold|extrabold|black)$/,
            'raw font weight — the typography utilities own weight',
          ],
          [
            /^(text|bg|border|ring|fill|stroke|from|via|to|divide|outline|decoration|accent|caret|shadow)-((slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}|white|black)$/,
            'Tailwind palette color — use the semantic color tokens',
          ],
          [
            /^(text|bg|border|ring|fill|stroke)-\[/,
            'arbitrary color/size value — never #hex, rgb(), or var() in classes',
          ],
        ];
        const check = (node, raw) => {
          if (typeof raw !== 'string') return;
          for (const cls of raw.split(/\s+/)) {
            if (!cls) continue;
            const token = cls.slice(cls.lastIndexOf(':') + 1).split('/')[0];
            if (RADIUS_CLASS.test(token) && !ALLOWED_RADIUS.test(token)) {
              context.report({
                node,
                messageId: 'banned',
                data: {
                  cls,
                  why: 'unsupported radius — use *-base, *-none for joined controls, or rounded-full',
                },
              });
              continue;
            }
            for (const [pattern, why] of BANNED) {
              if (pattern.test(token)) {
                context.report({ node, messageId: 'banned', data: { cls, why } });
              }
            }
          }
        };
        const walk = (node) => {
          if (!node) return;
          switch (node.type) {
            case 'Literal':
              check(node, node.value);
              break;
            case 'TemplateLiteral':
              node.quasis.forEach((q) => check(q, q.value.cooked));
              node.expressions.forEach(walk);
              break;
            case 'ConditionalExpression':
              walk(node.consequent);
              walk(node.alternate);
              break;
            case 'LogicalExpression':
              walk(node.right);
              break;
            case 'ArrayExpression':
              node.elements.forEach(walk);
              break;
            case 'JSXExpressionContainer':
              walk(node.expression);
              break;
          }
        };
        return {
          JSXAttribute(node) {
            if (node.name.type !== 'JSXIdentifier' || node.name.name !== 'className') return;
            if (!node.value) return;
            if (node.value.type === 'Literal') check(node.value, node.value.value);
            else walk(node.value);
          },
          CallExpression(node) {
            if (node.callee.type === 'Identifier' && node.callee.name === 'cn') {
              node.arguments.forEach(walk);
            }
          },
        };
      },
    },
    // Importing ONE symbol from a barrel forces Vite/Vitest to fetch and transform EVERY module
    // behind it — each may carry init side effects, so none can be skipped — and tree-shaking
    // often can't recover it.
    'no-barrel-files': {
      meta: {
        type: 'problem',
        docs: {
          description: 'index.ts(x) files that only re-export are barrels — banned',
        },
        schema: [],
        messages: {
          barrel:
            'This index file only re-exports — a barrel. Import the real modules directly, or give the file a real name if it earns real content.',
        },
      },
      create(context) {
        if (!/\/src\/.*\/index\.(ts|tsx)$/.test(context.filename)) return {};
        return {
          Program(node) {
            if (node.body.length === 0) return;
            const allReexports = node.body.every(
              (s) =>
                s.type === 'ExportAllDeclaration' ||
                (s.type === 'ExportNamedDeclaration' && s.source != null),
            );
            if (allReexports) {
              context.report({ node: node.body[0], messageId: 'barrel' });
            }
          },
        };
      },
    },
  },
};

export default reactService;
