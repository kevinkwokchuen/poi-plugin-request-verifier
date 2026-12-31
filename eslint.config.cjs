module.exports = [
  {
    ignores: ['tooling/node_modules/**', 'styles/settings-style.cjs'],
  },
  {
    // Run this on compiled JSX so component tags and React count as usages.
    files: ['**/*.cjs'],
    rules: {
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none', ignoreRestSiblings: true }],
    },
  },
  {
    files: ['**/*.{cjs,jsx}'],
    ignores: [
      'views/policy-panel.cjs',
      'views/panel.cjs',
      'views/controls.cjs',
      'views/farming-row.cjs',
      'views/leveling-section.cjs',
      'views/map-chart.cjs',
      'views/masking-panel.cjs',
    ],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'commonjs',
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: {
      'no-dupe-keys': 'error',
      'no-duplicate-case': 'error',
      'no-unreachable': 'error',
      'no-const-assign': 'error',
      'no-func-assign': 'error',
      'no-redeclare': 'error',
      'no-unsafe-finally': 'error',
      'no-unsafe-optional-chaining': 'error',
      'no-sparse-arrays': 'error',
      'no-fallthrough': 'error',
      'no-debugger': 'error',
      'no-var': 'error',
      'no-self-assign': 'error',
      'no-async-promise-executor': 'error',
      'no-dupe-args': 'error',
      'valid-typeof': 'error',
      'use-isnan': 'error',
    },
  },
]
