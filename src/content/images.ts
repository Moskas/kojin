import path from 'path'
import fs from 'fs/promises'
import sharp from 'sharp'
import { ditherToPalette } from './dither'

const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp'])
const ORIGINAL_EXTS = ['.jpg', '.jpeg', '.png', '.webp', '.JPG', '.JPEG', '.PNG']

// `dither` is the small, deliberately degraded grid image; `medium` is the clean lightbox image.
const VARIANTS = {
  dither: { width: 480, height: null, quality: 20, dither: true },
  medium: { width: 1600, height: null, quality: 87, dither: false },
} as const
type Variant = keyof typeof VARIANTS
const VARIANT_FILENAME = new RegExp(`^(${Object.keys(VARIANTS).join('|')})-(.+)\\.webp$`)

export const DATE_SLUG = /^\d{4}-\d{2}-\d{2}$/

// Route params arrive percent-decoded (`%2F` becomes `/`), so every user-supplied path segment
// must be checked before it is joined into a filesystem path.
export function isSafeSegment(s: string): boolean {
  return s.length > 0 && s !== '.' && s !== '..' && !/[/\\\0]/.test(s)
}

export interface CachedImage {
  path: string
  mtime: Date
}

export async function listImageFiles(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => [])
  return entries
    .filter(
      (e) =>
        e.isFile() && IMAGE_EXTS.has(path.extname(e.name).toLowerCase()) && !e.name.startsWith('_')
    )
    .map((e) => e.name)
    .sort()
}

async function findOriginal(dir: string, base: string): Promise<string | null> {
  for (const ext of ORIGINAL_EXTS) {
    const p = `${dir}/${base}${ext}`
    if (await Bun.file(p).exists()) return p
  }
  return null
}

// Second granularity: utimes cannot reproduce sub-millisecond source mtimes exactly.
const sameSecond = (a: Date, b: Date) =>
  Math.floor(a.getTime() / 1000) === Math.floor(b.getTime() / 1000)

// Writes to a temp file and renames so readers never see a partially written image. The output
// gets the original's mtime, which is how staleness is detected after an original is replaced.
async function renderVariant(original: string, outPath: string, variant: Variant, mtime: Date) {
  const { width, height, quality, dither } = VARIANTS[variant]
  const tmp = `${outPath}.${crypto.randomUUID()}.tmp`
  try {
    const resized = sharp(original).rotate().resize(width, height, { withoutEnlargement: true })
    if (dither) {
      const { data, info } = await resized
        .removeAlpha()
        .toColourspace('srgb')
        .raw()
        .toBuffer({ resolveWithObject: true })
      const raw = { width: info.width, height: info.height, channels: 3 as const }
      await sharp(ditherToPalette(data, info.width, info.height), { raw })
        .webp({ quality })
        .toFile(tmp)
    } else {
      await resized.webp({ quality }).toFile(tmp)
    }
    await fs.utimes(tmp, mtime, mtime)
    await fs.rename(tmp, outPath)
  } catch (err) {
    await fs.rm(tmp, { force: true })
    throw err
  }
}

// Concurrent requests for the same missing variant share one render.
const inFlight = new Map<string, Promise<void>>()

// Resolves a `dither-<base>.webp` / `medium-<base>.webp` request to a cached file, rendering it
// from the original in `sourceDir` when missing or older than the original.
export async function generateCachedImage(
  sourceDir: string,
  cacheDir: string,
  filename: string
): Promise<CachedImage | null> {
  const match = filename.match(VARIANT_FILENAME)
  if (!match) return null
  const variant = match[1] as Variant
  const base = match[2]
  if (!isSafeSegment(base)) return null

  const original = await findOriginal(sourceDir, base)
  if (!original) return null
  const { mtime } = await fs.stat(original)

  const outPath = `${cacheDir}/${filename}`
  const cached = await fs.stat(outPath).catch(() => null)
  if (!cached || !sameSecond(cached.mtime, mtime)) {
    let job = inFlight.get(outPath)
    if (!job) {
      job = fs
        .mkdir(cacheDir, { recursive: true })
        .then(() => renderVariant(original, outPath, variant, mtime))
        .finally(() => inFlight.delete(outPath))
      inFlight.set(outPath, job)
    }
    await job
  }

  return { path: outPath, mtime }
}
