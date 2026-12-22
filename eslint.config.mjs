import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default [
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['api/src/**/*.ts'],
    languageOptions: {
      globals: globals.node,
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
    },
  },
  {
    files: ['api/src/**/*.ts'],
    ignores: ['api/src/config/**/*.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'MemberExpression[object.name="process"][property.name="env"]',
          message: 'G5: process.env so pode ser acessado em api/src/config/.',
        },
        {
          selector: 'MemberExpression[object.name="process"][property.value="env"]',
          message: 'G5: process.env so pode ser acessado em api/src/config/.',
        },
        {
          selector: 'VariableDeclarator[init.name="process"] > ObjectPattern > Property[key.name="env"]',
          message: 'G5: process.env so pode ser acessado em api/src/config/.',
        },
      ],
    },
  },
  {
    files: ['web/src/**/*.{ts,tsx}'],
    languageOptions: {
      globals: globals.browser,
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
    },
  },
  {
    files: ['web/src/**/*.{ts,tsx}'],
    ignores: ['web/src/config/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'MemberExpression[object.type="MetaProperty"][property.name="env"]',
          message: 'G5: import.meta.env so pode ser acessado em web/src/config/.',
        },
        {
          selector: 'MemberExpression[object.type="MetaProperty"][property.value="env"]',
          message: 'G5: import.meta.env so pode ser acessado em web/src/config/.',
        },
        {
          selector: 'VariableDeclarator[init.type="MetaProperty"] > ObjectPattern > Property[key.name="env"]',
          message: 'G5: import.meta.env so pode ser acessado em web/src/config/.',
        },
      ],
    },
  },
]
