import matter from 'gray-matter'
import { logger } from '../logger'

const BLOGROLL_FILE = `${process.cwd()}/content/blogroll.md`

export interface BlogrollEntry {
  title: string
  url: string
  feed?: string
  button?: string
  description?: string
}

function str(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

export async function loadBlogroll(): Promise<BlogrollEntry[]> {
  const file = Bun.file(BLOGROLL_FILE)
  if (!(await file.exists())) return []

  const { data } = matter(await file.text())
  const raw: unknown[] = Array.isArray(data.blogs) ? data.blogs : []

  const entries: BlogrollEntry[] = []
  for (const item of raw) {
    const blog = (item ?? {}) as Record<string, unknown>
    const title = str(blog.title)
    const url = str(blog.url)
    if (!title || !url) {
      logger.error('blogroll', 'entry missing title or url', { entry: JSON.stringify(item) })
      continue
    }
    entries.push({
      title,
      url,
      feed: str(blog.feed),
      button: str(blog.button),
      description: str(blog.description),
    })
  }
  return entries
}
