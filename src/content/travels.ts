import path from 'path'
import fs from 'fs/promises'
import matter from 'gray-matter'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkRehype from 'remark-rehype'
import { remarkAlerts } from './alerts'
import rehypeStringify from 'rehype-stringify'
import {
  DATE_SLUG,
  isSafeSegment,
  listImageFiles,
  generateCachedImage as generateImage,
  type CachedImage,
} from './images'
import { isPublished } from './drafts'

const TRAVELS_DIR = `${process.cwd()}/content/travel`
const CACHE_DIR = `${process.cwd()}/cache/travels`

const noteProcessor = unified()
  .use(remarkParse)
  .use(remarkAlerts)
  .use(remarkRehype)
  .use(rehypeStringify)

export interface TravelPhoto {
  filename: string
  base: string
  thumb: string
  medium: string
}

export interface TravelEntry {
  country: string
  city: string
  date: string
  year: string
  draft?: boolean
  description?: string
  noteHtml?: string
  photos: TravelPhoto[]
}

export interface TravelCity {
  city: string
  entries: TravelEntry[]
  noteHtml?: string
}

export interface TravelCountry {
  country: string
  cities: TravelCity[]
  noteHtml?: string
}

async function readNote(
  dir: string
): Promise<{ html?: string; description?: string; preview?: string[]; draft?: boolean }> {
  const file = Bun.file(`${dir}/_note.md`)
  if (!(await file.exists())) return {}
  const raw = await file.text()
  const { data, content } = matter(raw)
  const html = String(await noteProcessor.process(content))
  return {
    html: content.trim() ? html : undefined,
    description: data.description,
    preview: Array.isArray(data.preview) ? data.preview : undefined,
    draft: data.draft === true,
  }
}

const isEntryPath = (country: string, city: string, date: string) =>
  isSafeSegment(country) && isSafeSegment(city) && DATE_SLUG.test(date)

export async function generateCachedImage(
  country: string,
  city: string,
  date: string,
  filename: string
): Promise<CachedImage | null> {
  if (!isEntryPath(country, city, date)) return null
  const key = `${country}/${city}/${date}`
  if (!isPublished(await readNote(`${TRAVELS_DIR}/${key}`))) return null
  return generateImage(`${TRAVELS_DIR}/${key}`, `${CACHE_DIR}/${key}`, filename)
}

function makePhotos(
  files: string[],
  country: string,
  city: string,
  date: string,
  limit?: number
): TravelPhoto[] {
  const subset = limit ? files.slice(0, limit) : files
  return subset.map((filename) => {
    const base = path.basename(filename, path.extname(filename))
    return {
      filename,
      base,
      thumb: `/travels/img/${country}/${city}/${date}/thumb-${base}.webp`,
      medium: `/travels/img/${country}/${city}/${date}/medium-${base}.webp`,
    }
  })
}

export async function loadTravels(): Promise<TravelCountry[]> {
  const countryEntries = await fs.readdir(TRAVELS_DIR, { withFileTypes: true }).catch(() => [])
  const countryDirs = countryEntries
    .filter((e) => e.isDirectory() && !e.name.startsWith('_'))
    .map((e) => e.name)
    .sort()

  const countries = await Promise.all(
    countryDirs.map(async (country) => {
      const countryPath = `${TRAVELS_DIR}/${country}`
      const [cityEntries, countryNote] = await Promise.all([
        fs.readdir(countryPath, { withFileTypes: true }).catch(() => []),
        readNote(countryPath),
      ])
      const cityDirs = cityEntries
        .filter((e) => e.isDirectory() && !e.name.startsWith('_'))
        .map((e) => e.name)
        .sort()

      const cities = await Promise.all(
        cityDirs.map(async (city) => {
          const cityPath = `${countryPath}/${city}`
          const [dateEntries, cityNote] = await Promise.all([
            fs.readdir(cityPath, { withFileTypes: true }).catch(() => []),
            readNote(cityPath),
          ])
          const dateDirs = dateEntries
            .filter((e) => e.isDirectory() && /^\d{4}-\d{2}-\d{2}$/.test(e.name))
            .map((e) => e.name)
            .sort()
            .reverse()

          const entries = await Promise.all(
            dateDirs.map(async (date) => {
              const entryDir = `${cityPath}/${date}`
              const [files, note] = await Promise.all([
                listImageFiles(entryDir),
                readNote(entryDir),
              ])
              const previewFiles = note.preview
                ? note.preview.filter((f) => files.includes(f))
                : files.slice(0, 6)
              return {
                country,
                city,
                date,
                year: date.slice(0, 4),
                description: note.description,
                draft: note.draft,
                photos: makePhotos(previewFiles, country, city, date),
              } satisfies TravelEntry
            })
          )

          return {
            city,
            entries: entries.filter(isPublished),
            noteHtml: cityNote.html,
          } satisfies TravelCity
        })
      )

      return {
        country,
        cities: cities.filter((c) => c.entries.length > 0),
        noteHtml: countryNote.html,
      } satisfies TravelCountry
    })
  )

  return countries.filter((c) => c.cities.length > 0)
}

export async function loadEntry(
  country: string,
  city: string,
  date: string
): Promise<TravelEntry | null> {
  if (!isEntryPath(country, city, date)) return null
  const entryDir = `${TRAVELS_DIR}/${country}/${city}/${date}`
  const [files, note] = await Promise.all([listImageFiles(entryDir), readNote(entryDir)])
  if (files.length === 0 && !note.html) return null
  if (!isPublished(note)) return null

  return {
    country,
    city,
    date,
    year: date.slice(0, 4),
    description: note.description,
    draft: note.draft,
    noteHtml: note.html,
    photos: makePhotos(files, country, city, date),
  }
}
