// Turns the library photographs in scripts/images/photos-src (Wikimedia
// Commons, picked with Hallmark's photo library; credits in src/data/photos.json and
// in the footer) into WebP/AVIF files in three widths under
// public/images/photos, and adds them to the image manifest
// (src/data/images.json) as `photos/<name>`.
//
//   npm run photos
//
// To use your own picture, replace the file in photos-src (keep its name, or
// point src/data/photos.json at the new one) and run the script again.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import sharp from 'sharp'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..')
const src = join(here, 'photos-src')
const out = join(root, 'public', 'images', 'photos')
const manifestPath = join(root, 'src', 'data', 'images.json')

const photos = JSON.parse(readFileSync(join(root, 'src', 'data', 'photos.json'), 'utf8'))
const widths = [480, 960, 1440]

mkdirSync(out, { recursive: true })
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
const hex = (n) => n.toString(16).padStart(2, '0')

for (const [name, { file }] of Object.entries(photos)) {
  const input = sharp(join(src, file)).rotate()
  const { width: w, height: h } = await input.metadata()
  const usable = widths.filter((x) => x <= w)
  for (const width of usable) {
    const resized = input.clone().resize({ width })
    await resized
      .clone()
      .webp({ quality: 74 })
      .toFile(join(out, `${name}-${width}.webp`))
    await resized
      .clone()
      .avif({ quality: 52 })
      .toFile(join(out, `${name}-${width}.avif`))
  }
  const { dominant } = await input.clone().stats()
  const blur = await input.clone().resize(12).webp({ quality: 40 }).toBuffer()
  const top = usable.at(-1)
  manifest[`photos/${name}`] = {
    w: top,
    h: Math.round((h * top) / w),
    widths: usable,
    avif: true,
    color: `#${hex(dominant.r)}${hex(dominant.g)}${hex(dominant.b)}`,
    blur: `data:image/webp;base64,${blur.toString('base64')}`,
  }
  console.log(`photos/${name}  ${usable.join(', ')}`)
}

writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
