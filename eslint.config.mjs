import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    '.next/**',
    'out/**',
    'build/**',
    'dist/**',
    'dist-electron/**',
    'node_modules/**',
    'public/**',
    'benchmark-results/**',
    'data/**',
    'next-env.d.ts',
  ]),
  {
    rules: {
      // The codebase intentionally uses `any` at a few external-SDK boundaries.
      '@typescript-eslint/no-explicit-any': 'warn',
      // React 19 hooks lint flags a few intentional hydrate/localStorage patterns.
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/exhaustive-deps': 'warn',
      '@next/next/no-img-element': 'warn',
    },
  },
]);

export default eslintConfig;
