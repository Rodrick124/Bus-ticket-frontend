import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * What WhatsApp and other apps show for a link to the site. They need full addresses, so these tags
 * are only added when VITE_SITE_URL is set, for example https://www.example.com.
 */
function linkPreview(): Plugin {
  let site = '';
  return {
    name: 'link-preview',
    configResolved({ env }) {
      site = String(env.VITE_SITE_URL ?? '').replace(/\/+$/, '');
    },
    transformIndexHtml() {
      if (!site) return [];
      const tags = {
        'og:type': 'website',
        'og:site_name': 'TranspoHub',
        'og:title': 'TranspoHub : réservez votre bus au Cameroun',
        'og:description': 'Comparez les trajets et choisissez votre place. Compare trips and choose your seat.',
        'og:locale': 'fr_CM',
        'og:url': `${site}/`,
        'og:image': `${site}/link-preview.png`,
        'og:image:width': '1200',
        'og:image:height': '630',
      };
      return [
        ...Object.entries(tags).map(([property, content]) => ({ tag: 'meta', attrs: { property, content } })),
        { tag: 'meta', attrs: { name: 'twitter:card', content: 'summary_large_image' } },
      ];
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), linkPreview()],
  build: {
    rolldownOptions: {
      treeshake: {
        // Importing these files changes nothing by itself, so a build with a backend can leave out the
        // demo's data. Without this rule it keeps the sample agencies and accounts.
        moduleSideEffects: [{ test: /[\\/]src[\\/]api[\\/]/, sideEffects: false }],
      },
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
