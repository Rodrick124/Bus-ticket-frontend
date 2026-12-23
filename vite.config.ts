import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          // The libraries every page needs. They change less often than the app, so after a release
          // returning visitors still have this file.
          groups: [{
            name: 'vendor',
            test: /node_modules[\\/](react|react-dom|scheduler|react-router|react-redux|redux|immer|reselect|@reduxjs[\\/]toolkit|axios|sonner)[\\/]/,
          }],
        },
      },
    },
  },
  test: {
    // Rules and API tests run in Node. Component tests start with `// @vitest-environment jsdom`.
    environment: 'node',
    globals: true,
    setupFiles: ['./vitest.setup.ts'],
    include: ['test/**/*.test.{js,ts,tsx}'],
    // The mock API tests wait on real timers to simulate the network.
    testTimeout: 15_000,
  },
});
