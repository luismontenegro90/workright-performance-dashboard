import {defineConfig} from 'astro/config';

// Webflow Cloud supplies the production adapter and mount. Node is for local QA only.
const local = process.env.WR_LOCAL === '1';
export default defineConfig({
  devToolbar: {enabled:false},
  ...(local ? {
    base: process.env.WR_BASE || '/performance-preview',
    output: 'server',
    adapter: (await import('@astrojs/node')).default({mode:'standalone'})
  } : {})
});
