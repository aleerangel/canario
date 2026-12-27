import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const HEX_COLOR_PATTERN = /#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/;
const SMALL_FONT_PATTERN = /\btext-\[(?:[0-9]|1[01])(?:\.\d+)?px\]|\bfont-size\s*:\s*(?:[0-9]|1[01])(?:\.\d+)?px\b/i;
const INTERNAL_SPEC_CODE_PATTERN = /\b(?:REQ|BR|AUD|UX|DS|CTR|MOD|DB|ARC|GOV|ADR|NFR|PRD|IDX|AGT)-[A-Z0-9-]+\b/;

const canarioRulesPlugin = {
  rules: {
    'no-literal-hex-color': {
      meta: {
        type: 'problem',
        docs: {
          description: 'Proibe cores hexadecimais literais fora de src/web/styles/tokens.css (DS-GOV-001).',
        },
        schema: [],
      },
      create(context) {
        function checkValue(node, value) {
          if (typeof value === 'string' && HEX_COLOR_PATTERN.test(value)) {
            context.report({
              node,
              message:
                'Cor hexadecimal literal proibida fora de src/web/styles/tokens.css. Use tokens semanticos do Design System.',
            });
          }
        }
        return {
          Literal(node) {
            checkValue(node, node.value);
          },
          TemplateElement(node) {
            checkValue(node, node.value.raw);
          },
        };
      },
    },
    'no-sub-12px-font': {
      meta: {
        type: 'problem',
        docs: {
          description: 'Proibe font-size menor que 12px na interface (GOV-QA-001 / DS-001).',
        },
        schema: [],
      },
      create(context) {
        function checkValue(node, value) {
          if (typeof value === 'string' && SMALL_FONT_PATTERN.test(value)) {
            context.report({
              node,
              message: 'Tamanho de fonte menor que 12px e proibido pela escala tipografica do Design System.',
            });
          }
        }
        return {
          Literal(node) {
            checkValue(node, node.value);
          },
          TemplateElement(node) {
            checkValue(node, node.value.raw);
          },
        };
      },
    },
    'no-internal-spec-codes-in-ui': {
      meta: {
        type: 'problem',
        docs: {
          description: 'Proibe codigos internos de especificacao (REQ-*, BR-*, AUD-*, etc.) em textos da UI (GOV-QA-001).',
        },
        schema: [],
      },
      create(context) {
        function checkValue(node, value) {
          if (typeof value === 'string' && INTERNAL_SPEC_CODE_PATTERN.test(value)) {
            context.report({
              node,
              message:
                'Codigo interno de especificacao nao pode ser exibido na interface do usuario.',
            });
          }
        }
        return {
          JSXText(node) {
            checkValue(node, node.value);
          },
          Literal(node) {
            if (node.parent && node.parent.type === 'JSXAttribute') {
              checkValue(node, node.value);
            }
          },
        };
      },
    },
  },
};

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      '.wrangler/**',
      'coverage/**',
      'drizzle/**',
      'docs/**',
      '.github/**',
      '.agents/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports' },
      ],
    },
  },
  // Fronteira ARC-LAY-001: src/domain/** zero I/O, zero SQL, zero React, zero Workers
  {
    files: ['src/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['node:*', 'fs', 'path', 'crypto', 'http', 'https', 'net', 'os', 'process'],
              message: 'src/domain deve ser 100% puro, sem I/O ou modulos Node.js (ARC-LAY-001).',
            },
            {
              group: ['../server/*', '../../server/*', '@server/*'],
              message: 'src/domain nao pode importar src/server (ARC-LAY-001).',
            },
            {
              group: ['../web/*', '../../web/*', '@web/*'],
              message: 'src/domain nao pode importar src/web (ARC-LAY-001).',
            },
            {
              group: [
                'react',
                'react-dom',
                'hono',
                'hono/*',
                'drizzle-orm',
                'drizzle-orm/*',
                'pg',
                '@neondatabase/*',
                'arctic',
              ],
              message: 'src/domain nao pode depender de React, Hono, Drizzle, SQL ou drivers de rede (ARC-LAY-001).',
            },
          ],
        },
      ],
    },
  },
  // Fronteira ARC-LAY-001: src/server/** nunca importa src/web ou React
  {
    files: ['src/server/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../web/*', '../../web/*', '@web/*', 'react', 'react-dom'],
              message: 'src/server nao pode importar src/web nem React (ARC-LAY-001).',
            },
          ],
        },
      ],
    },
  },
  // Fronteira ARC-LAY-001 + Anti-improvisacao visual DS-GOV-001 em src/web/**
  {
    files: ['src/web/**/*.ts', 'src/web/**/*.tsx'],
    plugins: {
      canario: canarioRulesPlugin,
    },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '../server/*',
                '../../server/*',
                '../../../server/*',
                '@server/*',
                'drizzle-orm',
                'drizzle-orm/*',
                'pg',
                '@neondatabase/*',
              ],
              allowTypeImports: true,
              message:
                'src/web nunca pode importar codigo runtime de src/server ou banco (use apenas import type para Hono RPC) (ARC-LAY-001).',
            },
          ],
        },
      ],
      'canario/no-literal-hex-color': 'error',
      'canario/no-sub-12px-font': 'error',
      'canario/no-internal-spec-codes-in-ui': 'error',
    },
  },
);
