import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist',
      'src/app/apis',
      'e2e/mock',
      '**/*.test.{ts,tsx}',
      '**/*.spec.{ts,tsx}',
      '**/__test__/**',
      '**/__tests__/**',
    ],
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      // The two rules v5's recommended set had; v7 adds the React Compiler
      // rules to recommended, which the code base is not ready for.
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      // antd only enters through @app/components: the branded wrappers
      // (@app/components/Button, Select, …) and @app/components/ui for the
      // components without a wrapper yet. Then a component can be restyled or
      // replaced in one place. The components and the antd setup are exempted
      // below.
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'antd',
              message: 'Import from @app/components/<Name> or @app/components/ui instead of antd.',
            },
          ],
          patterns: [
            {
              group: ['antd/*'],
              message: 'Import from @app/components/<Name> or @app/components/ui instead of antd.',
            },
          ],
        },
      ],
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
        },
      ],
    },
  },
  {
    // Inside @app/components antd is allowed, but these antd components have
    // branded wrappers: other components use those, not the raw antd one.
    files: ['src/app/components/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'antd',
              importNames: [
                'Button',
                'Popconfirm',
                'Checkbox',
                'Switch',
                'Radio',
                'Select',
                'Input',
                'InputNumber',
                'Tag',
              ],
              message:
                'Use the branded wrapper from @app/components/<Name> instead of the raw antd component (design system).',
            },
          ],
        },
      ],
    },
  },
  {
    // The wrappers themselves import the raw antd components they brand, and
    // the app root and its theme set antd up, and the test setup configures it.
    files: [
      'src/app/components/Button/**',
      'src/app/components/Popconfirm/**',
      'src/app/components/Checkbox/**',
      'src/app/components/Switch/**',
      'src/app/components/Radio/**',
      'src/app/components/Select/**',
      'src/app/components/Input/**',
      'src/app/components/InputNumber/**',
      'src/app/components/Tag/**',
      'src/app/index.tsx',
      'src/app/const/antdTheme.ts',
      'src/setupTests.ts',
    ],
    rules: {
      'no-restricted-imports': 'off',
    },
  },
);
