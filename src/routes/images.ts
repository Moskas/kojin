import type { Context } from 'hono'
import type { CachedImage } from '../content/images'

// Shared response for the generated-image routes (/photos/img, /travels/img). Images are cached
// for a day and then revalidated with If-Modified-Since, so a replaced original reaches browsers.
export function cachedImageResponse(c: Context, image: CachedImage | null) {
  if (!image) return c.notFound()

  const lastModified = Math.floor(image.mtime.getTime() / 1000) * 1000
  const headers = {
    'Content-Type': 'image/webp',
    'Cache-Control': 'public, max-age=86400',
    'Last-Modified': new Date(lastModified).toUTCString(),
  }

  const since = Date.parse(c.req.header('If-Modified-Since') ?? '')
  if (!Number.isNaN(since) && since >= lastModified) {
    return new Response(null, { status: 304, headers })
  }
  return new Response(Bun.file(image.path), { headers })
}
