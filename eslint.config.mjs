import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '.mise-data/**',
      '.pnpm-store/**',
      '.venv/**',
      '.worktrees/**',
      'node_modules/**',
      '**/dist/**',
      'playwright-report/**',
      'test-results/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    ...reactHooks.configs.flat.recommended,
  },
  {
    files: ['packages/engine/**/*.{ts,mts,cts,js,mjs,cjs}'],
    rules: {
      'no-restricted-imports': 'off',
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'zod',
              allowTypeImports: false,
              message: 'packages/engine must remain zero-dependency; do not import zod.',
            },
            {
              name: '@mahoraga/data',
              allowTypeImports: false,
              message: 'packages/engine may only use `import type` from @mahoraga/data/types.',
            },
            {
              name: '@mahoraga/data/types',
              allowTypeImports: true,
              message: 'packages/engine may only use `import type` from @mahoraga/data/types.',
            },
          ],
          patterns: [
            {
              group: [
                'zod/*',
                '@mahoraga/data/*',
                '!@mahoraga/data/types',
                '../data',
                '../data/**',
                '../../data',
                '../../data/**',
                '**/packages/data',
                '**/packages/data/**',
              ],
              allowTypeImports: false,
              message: 'packages/engine may only use `import type` from @mahoraga/data/types.',
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'ImportExpression[source.value=/^(zod(\\/|$)|@mahoraga\\/data(\\/|$)|(\\.\\.\\/)+data(\\/|$)|.*packages\\/data(\\/|$))/]',
          message: 'Dynamic imports from zod or packages/data are forbidden in packages/engine.',
        },
        {
          selector:
            'TSImportType[argument.literal.value=/^(zod(\\/|$)|@mahoraga\\/data(\\/(?!types$).+|$)|(\\.\\.\\/)+data(\\/|$)|.*packages\\/data(\\/|$))/]',
          message: 'packages/engine may only import types from @mahoraga/data/types.',
        },
      ],
    },
  },
);
