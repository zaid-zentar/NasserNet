import { fileURLToPath, URL } from 'node:url'

import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

/**
 * Preloads the two Latin font files every page renders with first (body text
 * and headings), so text paints in the right font without a late swap.
 * Arabic subsets load on demand through unicode-range.
 */
function preloadFonts(patterns: RegExp[]): Plugin {
  return {
    name: 'nn-preload-fonts',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const files = Object.keys(ctx.bundle ?? {}).filter((f) => patterns.some((p) => p.test(f)))
        return files.map((f) => ({
          tag: 'link',
          attrs: { rel: 'preload', href: `/${f}`, as: 'font', type: 'font/woff2', crossorigin: '' },
          injectTo: 'head' as const,
        }))
      },
    },
  }
}

/**
 * Removes a request waterfall: the entry script would only discover the
 * locale file and the route chunk after it runs. A tiny inline script picks
 * the visitor's language and current route and starts both downloads at once.
 */
function preloadRouteChunks(routes: [RegExp, string][]): Plugin {
  return {
    name: 'nn-preload-route-chunks',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const chunks = Object.values(ctx.bundle ?? {}).filter((c) => c.type === 'chunk')
        const find = (re: RegExp) =>
          chunks.find((c) => c.facadeModuleId && re.test(c.facadeModuleId))?.fileName
        const locales = Object.fromEntries(
          ['ar', 'fr', 'en'].map((l) => [l, find(new RegExp(`locales/${l}\\.json$`))]),
        )
        const pages = routes.map(([re, page]) => [re.source, find(new RegExp(`${page}\\.tsx$`))])
        const code = `(function(){var d=document,h=d.head,a=function(f){if(!f)return;var l=d.createElement('link');l.rel='modulepreload';l.href='/'+f;h.appendChild(l)};a(${JSON.stringify(locales)}[d.documentElement.lang]);var r=${JSON.stringify(pages)};for(var i=0;i<r.length;i++){if(new RegExp(r[i][0]).test(location.pathname)){a(r[i][1]);break}}})()`
        return [{ tag: 'script', children: code, injectTo: 'head' as const }]
      },
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    preloadRouteChunks([
      [/^\/$/, 'HomePage'],
      [/^\/(shop|category)/, 'ShopPage'],
      [/^\/product\//, 'ProductPage'],
      [/^\/checkout/, 'CheckoutPage'],
    ]),
    preloadFonts([
      /inter-latin-400-normal.*\.woff2$/,
      /bricolage-grotesque-latin-800-normal.*\.woff2$/,
    ]),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    // Keep the font files as separate assets (never inlined) so they cache and preload.
    assetsInlineLimit: (file) => (file.endsWith('.woff2') ? false : undefined),
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    env: { VITE_USE_MOCK: 'true' },
  },
})
