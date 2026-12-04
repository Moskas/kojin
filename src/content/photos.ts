import path from 'path'
import fs from 'fs/promises'
import matter from 'gray-matter'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkRehype from 'remark-rehype'
import { remarkAlerts } from './alerts'
import rehypeStringify from 'rehype-stringify'
import exifr from 'exifr'
import {
  DATE_SLUG,
  listImageFiles,
  generateCachedImage as generateImage,
  type CachedImage,
} from './images'

const PHOTOS_DIR = `${process.cwd()}/content/photos`
const CACHE_DIR = `${process.cwd()}/cache/photos`

const noteProcessor = unified()
  .use(remarkParse)
  .use(remarkAlerts)
  .use(remarkRehype)
  .use(rehypeStringify)

export interface PhotoExif {
  camera?: string
  lens?: string
  focalLength?: string
  aperture?: string
  shutterSpeed?: string
  iso?: number
}

export interface Photo {
  filename: string
  base: string
  date?: string
  thumb: string
  medium: string
  exif?: PhotoExif
}

export interface DayEntry {
  date: string
  title?: string
  noteHtml?: string
  tags: string[]
  photos: Photo[]
}

async function readNote(dir: string): Promise<{ title?: string; html?: string; tags: string[] }> {
  const file = Bun.file(`${dir}/_note.md`)
  if (!(await file.exists())) return { tags: [] }
  const { data, content } = matter(await file.text())
  const tags = Array.isArray(data.tags) ? data.tags.map(String) : []
  const html = content.trim() ? String(await noteProcessor.process(content)) : undefined
  const title = typeof data.title === 'string' && data.title.trim() ? data.title.trim() : undefined
  return { title, html, tags }
}

async function readExif(filePath: string): Promise<PhotoExif | undefined> {
  try {
    const data = await exifr.parse(filePath, {
      pick: ['Make', 'Model', 'LensModel', 'FocalLength', 'FNumber', 'ExposureTime', 'ISO'],
    })
    if (!data) return undefined
    const et = data.ExposureTime
    const shutter = et ? (et >= 1 ? `${et}s` : `1/${Math.round(1 / et)}s`) : undefined
    return {
      camera: [data.Make, data.Model].filter(Boolean).join(' ') || undefined,
      lens: data.LensModel,
      focalLength: data.FocalLength ? `${Math.round(data.FocalLength)}mm` : undefined,
      aperture: data.FNumber ? `f/${data.FNumber}` : undefined,
      shutterSpeed: shutter,
      iso: data.ISO,
    }
  } catch {
    return undefined
  }
}

export async function generateCachedImage(
  dateSlug: string,
  filename: string
): Promise<CachedImage | null> {
  if (!DATE_SLUG.test(dateSlug)) return null
  return generateImage(`${PHOTOS_DIR}/${dateSlug}`, `${CACHE_DIR}/${dateSlug}`, filename)
}

export async function loadRoll(): Promise<DayEntry[]> {
  const entries = await fs.readdir(PHOTOS_DIR, { withFileTypes: true }).catch(() => [])
  const dateDirs = entries
    .filter((e) => e.isDirectory() && /^\d{4}-\d{2}-\d{2}$/.test(e.name))
    .map((e) => e.name)
    .sort()
    .reverse()

  return Promise.all(
    dateDirs.map(async (date) => {
      const dayDir = `${PHOTOS_DIR}/${date}`
      const [files, note] = await Promise.all([listImageFiles(dayDir), readNote(dayDir)])
      const photos = await Promise.all(
        files.map(async (filename) => {
          const base = path.basename(filename, path.extname(filename))
          return {
            filename,
            base,
            thumb: `/photos/img/${date}/thumb-${base}.webp`,
            medium: `/photos/img/${date}/medium-${base}.webp`,
            exif: await readExif(`${dayDir}/${filename}`),
          }
        })
      )
      return { date, title: note.title, noteHtml: note.html, tags: note.tags, photos }
    })
  )
}

export async function getRecentPhotos(count: number): Promise<Photo[]> {
  const entries = await fs.readdir(PHOTOS_DIR, { withFileTypes: true }).catch(() => [])
  const dateDirs = entries
    .filter((e) => e.isDirectory() && /^\d{4}-\d{2}-\d{2}$/.test(e.name))
    .map((e) => e.name)
    .sort()
    .reverse()

  const results: Photo[] = []
  for (const date of dateDirs) {
    if (results.length >= count) break
    const files = await listImageFiles(`${PHOTOS_DIR}/${date}`)
    for (const file of files.slice(0, count - results.length)) {
      const base = path.basename(file, path.extname(file))
      results.push({
        filename: file,
        base,
        date,
        thumb: `/photos/img/${date}/thumb-${base}.webp`,
        medium: `/photos/img/${date}/medium-${base}.webp`,
      })
    }
  }
  return results
}
