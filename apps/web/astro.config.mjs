// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

// Set PUBLIC_SITE_URL on Render to the production domain.
const site = process.env.PUBLIC_SITE_URL || 'http://localhost:4321';

export default defineConfig({
  site,
  output: 'static',
  integrations: [
    react(),
    sitemap({ filter: (page) => !/\/(404|account|admin|cli|3dtest)\b/.test(page) && !/\/items\/$/.test(page) }),
  ],
  vite: {
    plugins: [tailwindcss()],
    // Read .env from the monorepo root
    envDir: fileURLToPath(new URL('../../', import.meta.url)),
    resolve: {
      // Registry items live outside this app; make sure they share one copy of React/three.
      dedupe: ['react', 'react-dom', 'three', '@react-three/fiber', '@react-three/drei'],
    },
  },
});
