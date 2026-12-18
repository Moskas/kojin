import { Hono } from 'hono'
import { serveStatic } from '@hono/bun'
import { blogRoutes } from './routes/blog'
import { gardenRoutes } from './routes/garden'
import { photosRoutes } from './routes/photos'
import { projectsRoutes } from './routes/projects'
import { usesRoute } from './routes/uses'
import { bookshelfRoute } from './routes/bookshelf'
import { watchlistRoute } from './routes/watchlist'
import { searchRoutes } from './routes/search'
import { feedRoute } from './routes/feed'
import { photosFeedRoute } from './routes/photos-feed'
import { homeRoute } from './routes/home'
import { nowRoute } from './routes/now'
import { aboutRoute } from './routes/about'
import { sitemapRoute } from './routes/sitemap'
import { travelsRoutes } from './routes/travels'
import { blogrollRoute } from './routes/blogroll'
import { buildIndexes } from './content/index'
import { getListenbrainzData } from './content/listenbrainz'
import { getAnilistData } from './content/anilist'
import { logger } from './logger'
import { NotFound } from './views/not-found'

const app = new Hono()

app.use('*', async (c, next) => {
  const start = Date.now()
  await next()
  const ms = Date.now() - start
  logger.info('http', `${c.req.method} ${c.req.path}`, { status: c.res.status, ms })
})

app.use('/static/*', serveStatic({ root: './src' }))

app.route('/', homeRoute)
app.route('/now', nowRoute)
app.route('/about', aboutRoute)
app.route('/blog', blogRoutes)
app.route('/garden', gardenRoutes)
app.route('/photos/feed.xml', photosFeedRoute)
app.route('/photos', photosRoutes)
app.route('/projects', projectsRoutes)
app.route('/uses', usesRoute)
app.route('/blogroll', blogrollRoute)
app.route('/bookshelf', bookshelfRoute)
app.route('/watchlist', watchlistRoute)
app.route('/search', searchRoutes)
app.route('/feed.xml', feedRoute)
app.route('/sitemap', sitemapRoute)
app.route('/travels', travelsRoutes)

app.notFound((c) => c.html(<NotFound />, 404))

const port = parseInt(process.env.PORT ?? '3000')

try {
  await buildIndexes()
} catch (err) {
  logger.error('server', 'buildIndexes failed', { error: String(err) })
  throw err
}
// warm the now page caches so the first visitor does not wait on the APIs
void getListenbrainzData()
void getAnilistData()

// Explicit Bun.serve: a default export makes Bun print its own "development server" banner
Bun.serve({ port, fetch: app.fetch })
logger.info('server', `kojin running at http://localhost:${port}`)
