import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'playwright-report', 'test-results', '.wrangler'] },
  { files: ['**/*.ts', '**/*.tsx'], extends: tseslint.configs.recommended },
)
