import { Hono } from 'hono'
import { loadRoll, generateCachedImage, type DayEntry } from '../content/photos'
import { PhotoIndex } from '../views/photos/index'
import { PhotoRoll } from '../views/photos/roll'
import { cachedImageResponse } from './images'

export const photosRoutes = new Hono()

function tagCounts(days: DayEntry[]): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const day of days) for (const tag of day.tags) counts[tag] = (counts[tag] ?? 0) + 1
  return counts
}

function filterByTag(days: DayEntry[], tag: string | undefined): DayEntry[] {
  return tag ? days.filter((d) => d.tags.includes(tag)) : days
}

photosRoutes.get('/', async (c) => {
  const days = await loadRoll()
  const activeTag = c.req.query('tag') || undefined
  return c.html(
    <PhotoIndex
      days={filterByTag(days, activeTag)}
      activeTag={activeTag}
      tagCounts={tagCounts(days)}
    />
  )
})

photosRoutes.get('/feed', async (c) => {
  const days = await loadRoll()
  const activeTag = c.req.query('tag') || undefined
  return c.html(<PhotoRoll days={filterByTag(days, activeTag)} activeTag={activeTag} />)
})

photosRoutes.get('/img/:date/:filename', async (c) => {
  const { date, filename } = c.req.param()
  return cachedImageResponse(c, await generateCachedImage(date, filename))
})
