import { Hono } from 'hono'
import { loadBlogroll } from '../content/blogroll'
import { BlogrollPage } from '../views/blogroll/index'

export const blogrollRoute = new Hono()

blogrollRoute.get('/', async (c) => {
  const blogs = await loadBlogroll()
  const showButtons = c.req.query('buttons') !== 'off'
  return c.html(<BlogrollPage blogs={blogs} showButtons={showButtons} />)
})
