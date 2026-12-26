import { defineConfig } from 'astro/config';
import preact from '@astrojs/preact';

export default defineConfig({
  // Set SITE_URL to the real domain when deploying, so canonical links are right.
  site: process.env.SITE_URL || 'http://localhost:4321',
  // Set by the GitHub Pages workflow when the site lives in a subfolder.
  base: process.env.BASE_PATH || '/',
  integrations: [preact()],
});
