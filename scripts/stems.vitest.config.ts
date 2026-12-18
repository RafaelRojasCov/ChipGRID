import { defineConfig } from 'vitest/config';

// Runs only scripts/render-stems.test.ts (the vitest runner gives us TS + the app's own modules).
export default defineConfig({
  test: { environment: 'node', include: ['scripts/render-stems.test.ts'], testTimeout: 120000 },
});
