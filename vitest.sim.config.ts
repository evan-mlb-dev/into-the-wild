import { defineConfig } from 'vitest/config';

/** Balance simulations: long-running, kept out of the regular test run. `npx vitest run -c vitest.sim.config.ts` */
export default defineConfig({
  test: {
    include: ['sim/**/*.sim.ts'],
    testTimeout: 3_600_000,
  },
});
