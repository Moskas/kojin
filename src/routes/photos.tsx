import { Hono } from 'hono'
import { loadRoll, generateCachedImage } from '../content/photos'
import { PhotoRoll } from '../views/photos/roll'
import { cachedImageResponse } from './images'

export const photosRoutes = new Hono()

photosRoutes.get('/', async (c) => {
  const days = await loadRoll()
  return c.html(<PhotoRoll days={days} />)
})

photosRoutes.get('/img/:date/:filename', async (c) => {
  const { date, filename } = c.req.param()
  return cachedImageResponse(c, await generateCachedImage(date, filename))
})
