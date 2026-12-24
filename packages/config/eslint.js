import js from '@eslint/js'
import tseslint from 'typescript-eslint'

const framework = ['@nestjs/*', 'express', 'pg', '@supabase/*', 'livekit-*', '@google-cloud/*']

/** Strictest type-checked rules, plus the layer rules of the API. */
export const strict = (rootDir) => tseslint.config(
  { ignores: ['**/dist/**', '**/.next/**', '**/.stack/**', '**/node_modules/**', '**/next-env.d.ts', '**/*.js', '**/*.mjs', 'engine/**'] },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  { languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: rootDir } } },
  {
    rules: {
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      // An arrow function that only forwards a call is clear enough.
      '@typescript-eslint/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true }],
      // React event handlers may be async; they report their own errors.
      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: { attributes: false } }],
      // A leading underscore marks a value that is dropped on purpose.
      '@typescript-eslint/no-unused-vars': ['error', { varsIgnorePattern: '^_', argsIgnorePattern: '^_' }],
      // NestJS modules are classes that hold only a decorator.
      '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }],
    },
  },
  {
    // Tests read untyped JSON on purpose: a wrong shape fails the assertion.
    files: ['**/test/**/*.ts', '**/e2e/**/*.ts'],
    rules: Object.fromEntries(['no-non-null-assertion', 'no-unsafe-argument', 'no-unsafe-assignment', 'no-unsafe-call', 'no-unsafe-member-access', 'no-unsafe-return', 'require-await', 'unbound-method'].map((r) => [`@typescript-eslint/${r}`, 'off'])),
  },
  {
    files: ['apps/api/src/**/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [
        { group: framework, message: 'Domain code must not depend on a framework or vendor.' },
        { group: ['**/application/**', '**/infrastructure/**', '**/http/**'], message: 'Domain code must not depend on outer layers.' },
      ] }],
    },
  },
  {
    files: ['apps/api/src/**/application/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [
        { group: framework, message: 'Application code uses ports, not a framework or vendor.' },
        { group: ['**/infrastructure/**', '**/http/**'], message: 'Application code must not depend on outer layers.' },
      ] }],
    },
  },
)
