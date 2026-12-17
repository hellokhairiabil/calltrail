import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Fixtures are analysed as data. Some are named like tests on purpose.
    exclude: [...configDefaults.exclude, '**/__fixtures__/**'],
  },
});
