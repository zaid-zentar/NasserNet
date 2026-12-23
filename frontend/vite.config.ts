import { createHash } from 'node:crypto'
import { fileURLToPath, URL } from 'node:url'

import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { loadEnv, type Plugin } from 'vite'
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

const origin = (url: string | undefined) => {
  try {
    return url ? new URL(url).origin : ''
  } catch {
    return ''
  }
}

/**
 * Content-Security-Policy for builds, as a <meta> tag. Only the app's own
 * files and the inline scripts of this very index.html (by hash) can run, and
 * the browser can only call the API, Cloudinary uploads and Firebase sign-in.
 * Headers a <meta> cannot carry (frame-ancestors, HSTS) are in vercel.json.
 */
function contentSecurityPolicy(apiUrl: string | undefined, emulator?: string): Plugin {
  return {
    name: 'nn-csp',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
          ([, code]) => `'sha256-${createHash('sha256').update(code!).digest('base64')}'`,
        )
        const connect = [
          "'self'",
          origin(apiUrl),
          'https://api.cloudinary.com',
          'https://identitytoolkit.googleapis.com',
          'https://securetoken.googleapis.com',
          emulator ? `http://${emulator}` : '',
        ]
        const policy = [
          "default-src 'self'",
          `script-src 'self' ${hashes.join(' ')}`,
          // Style attributes set by the UI libraries.
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: blob: https:",
          "font-src 'self'",
          `connect-src ${connect.filter(Boolean).join(' ')}`,
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'self'",
        ].join('; ')
        return html.replace(
          /(<meta charset="UTF-8"\s*\/?>)/i,
          `$1\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`,
        )
      },
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  return {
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
        /hanken-grotesk-latin-400-normal.*\.woff2$/,
        /fraunces-latin-300-normal.*\.woff2$/,
      ]),
      // Last: it hashes the inline scripts added above.
      contentSecurityPolicy(
        env.VITE_API_URL,
        mode === 'e2e' ? env.VITE_FIREBASE_AUTH_EMULATOR_HOST : undefined,
      ),
    ],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                // Changes only on a library update, so returning shoppers keep it cached
                // when a new version of the store is published.
                name: 'vendor',
                test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler|@tanstack|i18next|react-i18next|axios)[\\/]/,
              },
            ],
          },
        },
      },
      // Keep the font files as separate assets (never inlined) so they cache and preload.
      assetsInlineLimit: (file) => (file.endsWith('.woff2') ? false : undefined),
    },
    test: {
      environment: 'jsdom',
      include: ['src/**/*.test.{ts,tsx}'],
      setupFiles: './src/test/setup.ts',
      env: { VITE_USE_MOCK: 'true' },
    },
  }
})
