// Renders the locally generated catalog artwork (art.mjs) to PNG with the
// preinstalled Chromium, then writes optimised WebP/AVIF files in three widths
// to public/images and a manifest (sizes, dominant colour, blur placeholder)
// to src/data/images.json.
//
//   node scripts/images/build-images.mjs
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { chromium } from 'playwright'
import sharp from 'sharp'

import { drawings, shade, zellige } from './art.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const out = join(root, 'public', 'images')

// --------------------------------------------------------------------------
// What to draw
// --------------------------------------------------------------------------
export const products = {
  'kaftan-zellige': ['kaftan', { color: '#2a3bc4', accent: '#e9b949' }, '#eef0fb'],
  'kaftan-emerald': ['kaftan', { color: '#0e7a5a', accent: '#f3d27a' }, '#e8f4ee'],
  'djellaba-sand': ['kaftan', { color: '#c8a27a', accent: '#6b4b2f' }, '#f6efe6'],
  'sneaker-urban': ['sneaker', { color: '#e3e6ee', accent: '#2a3bc4' }, '#e6eaf7'],
  'sneaker-runner': ['sneaker', { color: '#d7341a', accent: '#ffffff' }, '#fbebe7'],
  'babouche-saffron': ['babouche', { color: '#e3a92b', accent: '#8a4b12' }, '#fbf2de'],
  'headphones-studio': ['headphones', { color: '#2a2f45', accent: '#11141f' }, '#eceef4'],
  'headphones-sky': ['headphones', { color: '#8fb3ff', accent: '#2a3bc4' }, '#e9efff'],
  'speaker-mini': ['speaker', { color: '#0e7a5a', accent: '#f5b301' }, '#e6f3ed'],
  'phone-pro': ['phone', { color: '#3a3f52', accent: '#5b7cfa' }, '#eceef6'],
  'earbuds-air': ['earbuds', { color: '#e9ebf0' }, '#e4e7ef'],
  'smartwatch-sport': ['smartwatch', { color: '#ff6b3d', accent: '#ff8a3d' }, '#fff0e8'],
  'teapot-silver': ['teapot', { color: '#c9cdd6' }, '#eceff4'],
  'tajine-clay': ['tajine', { color: '#b5502f', accent: '#f3e3c3' }, '#f8ebe3'],
  'lantern-brass': ['lantern', { color: '#c9a25b', accent: '#ffcf6b' }, '#20264a'],
  'perfume-rose': ['perfume', { color: '#e8a3b5', accent: '#c9a25b' }, '#fbedf1'],
  'argan-cream': ['creamjar', { color: '#0e7a5a', accent: '#ffffff' }, '#e8f4ee'],
  'perfume-oud': ['perfume', { color: '#6b3d2a', accent: '#c9a25b' }, '#f3eae3'],
  'watch-classic': ['watch', { color: '#6b3d2a', accent: '#c9a25b' }, '#f4ece5'],
  'sunglasses-aviator': ['sunglasses', { color: '#1f2433', accent: '#3d5bd9' }, '#eef0fb'],
  'watch-steel': ['watch', { color: '#3a3f52', accent: '#c9cdd6' }, '#eceef4'],
  'handbag-cognac': ['handbag', { color: '#b5652f', accent: '#e9c46a' }, '#f7ece3'],
  'backpack-city': ['backpack', { color: '#2a3bc4', accent: '#f5b301' }, '#edf0fb'],
  'handbag-noir': ['handbag', { color: '#2a2f45', accent: '#c9a25b' }, '#eceef4'],
}

const categories = {
  fashion: ['kaftan', { color: '#2a3bc4', accent: '#e9b949' }],
  shoes: ['sneaker', { color: '#d7341a', accent: '#ffffff' }],
  electronics: ['headphones', { color: '#2a2f45', accent: '#11141f' }],
  phones: ['phone', { color: '#3a3f52', accent: '#5b7cfa' }],
  home: ['teapot', { color: '#c9cdd6' }],
  beauty: ['perfume', { color: '#e8a3b5', accent: '#c9a25b' }],
  watches: ['watch', { color: '#6b3d2a', accent: '#c9a25b' }],
  bags: ['handbag', { color: '#b5652f', accent: '#e9c46a' }],
}

// [drawing, params, x, y, scale] placed in a 1200x1000 canvas
const scenes = {
  'hero-fashion': [
    ['kaftan', { color: '#f5b301', accent: '#2a3bc4' }, 330, -10, 0.95],
    ['handbag', { color: '#d7341a', accent: '#f5b301' }, 640, 380, 0.6],
    ['babouche', { color: '#ffffff', accent: '#2a3bc4' }, 40, 520, 0.55],
  ],
  'hero-tech': [
    ['headphones', { color: '#ffffff', accent: '#2a2f45' }, 300, 0, 0.85],
    ['phone', { color: '#11141f', accent: '#f5b301' }, 40, 300, 0.7],
    ['smartwatch', { color: '#f5b301', accent: '#d7341a' }, 720, 330, 0.62],
  ],
  'hero-home': [
    ['lantern', { color: '#e9b949', accent: '#fff1c9' }, 40, 20, 0.78],
    ['teapot', { color: '#e1e4ea' }, 380, 240, 0.72],
    ['tajine', { color: '#d7341a', accent: '#fff1c9' }, 700, 380, 0.6],
  ],
  'banner-beauty': [
    ['perfume', { color: '#f6c1cf', accent: '#c9a25b' }, 60, 40, 0.8],
    ['creamjar', { color: '#0e7a5a', accent: '#ffffff' }, 470, 330, 0.62],
  ],
  'banner-bags': [
    ['backpack', { color: '#f5b301', accent: '#2a3bc4' }, 80, 40, 0.8],
    ['sunglasses', { color: '#11141f', accent: '#5b7cfa' }, 470, 470, 0.62],
  ],
}

// --------------------------------------------------------------------------
// SVG assembly
// --------------------------------------------------------------------------
const filters = `<filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="18"/></filter>`

// Every product sits on the same warm paper (the store's palette), so the
// catalogue reads as one set; the per-product tint above is no longer used.
const PAPER = '#ece5db'

function productSvg([kind, params], alt) {
  const bg = PAPER
  const d = drawings[kind](params)
  const backdrop = alt
    ? `<defs>${zellige(shade(bg, -0.02), shade(bg, -0.14))}</defs><rect width="1000" height="1250" fill="url(#zl)"/>`
    : `<defs><radialGradient id="bgr" cx=".5" cy=".42" r=".75"><stop offset="0" stop-color="${shade(bg, 0.55)}"/><stop offset="1" stop-color="${bg}"/></radialGradient></defs><rect width="1000" height="1250" fill="url(#bgr)"/>`
  const place = alt
    ? 'translate(500 640) rotate(-7) scale(1.12) translate(-500 -500)'
    : 'translate(500 640) scale(0.86) translate(-500 -500)'
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1250" width="1200" height="1500">
<defs>${filters}${d.defs}</defs>${backdrop}<g transform="${place}">${d.body}</g></svg>`
}

function singleSvg([kind, params]) {
  const d = drawings[kind](params)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" width="800" height="800">
<defs>${filters}${d.defs}</defs><g transform="translate(500 500) scale(0.9) translate(-500 -500)">${d.body}</g></svg>`
}

function sceneSvg(items) {
  let defs = filters
  let body = ''
  for (const [kind, params, x, y, s] of items) {
    const d = drawings[kind](params)
    defs += d.defs
    body += `<g transform="translate(${x} ${y}) scale(${s})">${d.body}</g>`
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1000" width="1440" height="1200"><defs>${defs}</defs>${body}</svg>`
}

// --------------------------------------------------------------------------
// Render + optimise
// --------------------------------------------------------------------------
const jobs = []
for (const [key, spec] of Object.entries(products)) {
  jobs.push({
    key: `products/${key}-1`,
    svg: productSvg(spec, false),
    w: 1200,
    h: 1500,
    alpha: false,
    widths: [320, 640, 960],
    avif: false,
  })
  jobs.push({
    key: `products/${key}-2`,
    svg: productSvg(spec, true),
    w: 1200,
    h: 1500,
    alpha: false,
    widths: [320, 640, 960],
    avif: false,
  })
}
for (const [key, spec] of Object.entries(categories)) {
  jobs.push({
    key: `categories/${key}`,
    svg: singleSvg(spec),
    w: 800,
    h: 800,
    alpha: true,
    widths: [160, 320, 480],
    avif: false,
  })
}
for (const [key, items] of Object.entries(scenes)) {
  const hero = key.startsWith('hero')
  jobs.push({
    key: `${hero ? 'hero' : 'banners'}/${key}`,
    svg: sceneSvg(items),
    w: 1440,
    h: 1200,
    alpha: true,
    widths: hero ? [480, 800, 1200] : [400, 640, 960],
    avif: true,
  })
}

// Chromium renders the SVG when Playwright's browser is installed; otherwise
// sharp (librsvg) does, which needs nothing extra.
let browser = null
let page = null
try {
  browser = await chromium.launch()
  page = await browser.newPage({ deviceScaleFactor: 1 })
} catch {
  console.log('Chromium not installed: rendering with sharp')
}
// Keep entries other scripts own (photos/* from build-photos.mjs).
const manifestPath = join(root, 'src', 'data', 'images.json')
const manifest = Object.fromEntries(
  Object.entries(
    existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {},
  ).filter(([key]) => key.startsWith('photos/')),
)

for (const job of jobs) {
  let png
  if (page) {
    await page.setViewportSize({ width: job.w, height: job.h })
    await page.setContent(
      `<html><body style="margin:0;background:transparent">${job.svg}</body></html>`,
    )
    png = await page.locator('svg').screenshot({ omitBackground: job.alpha })
  } else {
    png = await sharp(Buffer.from(job.svg)).png().toBuffer()
  }
  if (job.alpha) {
    // Crop transparent margins so the artwork fills its box, then keep a small gutter.
    const trimmed = await sharp(png).trim().toBuffer({ resolveWithObject: true })
    const pad = Math.round(Math.max(trimmed.info.width, trimmed.info.height) * 0.04)
    png = await sharp(trimmed.data)
      .extend({
        top: pad,
        bottom: pad,
        left: pad,
        right: pad,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .png()
      .toBuffer()
  }
  const meta = await sharp(png).metadata()

  const dir = join(out, dirname(job.key))
  mkdirSync(dir, { recursive: true })
  const base = join(out, job.key)
  const ratio = meta.height / meta.width
  for (const w of job.widths) {
    const img = sharp(png).resize({ width: w })
    await img
      .clone()
      .webp({ quality: job.alpha ? 80 : 76, alphaQuality: 80, effort: 5 })
      .toFile(`${base}-${w}.webp`)
    if (job.avif) await img.clone().avif({ quality: 52, effort: 5 }).toFile(`${base}-${w}.avif`)
  }
  const { dominant } = await sharp(png).stats()
  const tiny = await sharp(png).resize({ width: 12 }).webp({ quality: 40 }).toBuffer()
  manifest[job.key] = {
    w: job.widths.at(-1),
    h: Math.round(job.widths.at(-1) * ratio),
    widths: job.widths,
    avif: job.avif,
    color: `#${[dominant.r, dominant.g, dominant.b].map((v) => v.toString(16).padStart(2, '0')).join('')}`,
    blur: `data:image/webp;base64,${tiny.toString('base64')}`,
  }
  process.stdout.write('.')
}
await browser?.close()

mkdirSync(join(root, 'src', 'data'), { recursive: true })
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
console.log(`\n${jobs.length} images written`)
