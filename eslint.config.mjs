import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FlatCompat } from '@eslint/eslintrc';

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

export default [
  { ignores: ['.next/**', 'node_modules/**', 'mobile/**', 'out/**', 'dist/**', '.amplify/**', '.amplify-hosting/**', 'next-env.d.ts'] },
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    rules: {
      // Loosely typed code is reported but does not fail the build; tighten file by file.
      '@typescript-eslint/no-explicit-any': 'warn',
    },
  },
];
