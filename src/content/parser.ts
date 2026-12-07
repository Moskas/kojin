import path from 'path'
import matter from 'gray-matter'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import remarkRehype from 'remark-rehype'
import { remarkAlerts } from './alerts'
import rehypeStringify from 'rehype-stringify'
import rehypeHighlight from 'rehype-highlight'
import rehypeSlug from 'rehype-slug'
import { visit } from 'unist-util-visit'
import { isPublished } from './drafts'

export interface Frontmatter {
  title: string
  date: string
  updated?: string
  tags?: string[]
  draft?: boolean
  description?: string
}

function toDateString(value: string | Date): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : value
}

export type TocItem = { depth: number; id: string; text: string }

export interface ParsedContent {
  frontmatter: Frontmatter
  html: string
  slug: string
  filename: string
  headings: TocItem[]
}

// Recurse so inline code, emphasis and links inside headings keep their text
function nodeText(node: any): string {
  if (node.type === 'text') return node.value
  return (node.children ?? []).map(nodeText).join('')
}

function collectHeadings() {
  return (tree: any, file: any) => {
    const headings: TocItem[] = []
    visit(tree, 'element', (node: any) => {
      if (/^h[1-4]$/.test(node.tagName) && node.properties?.id) {
        const text = nodeText(node).trim()
        headings.push({ depth: parseInt(node.tagName[1]), id: node.properties.id, text })
      }
    })
    file.data.headings = headings
  }
}

const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkAlerts)
  .use(remarkRehype)
  .use(rehypeHighlight)
  .use(rehypeSlug)
  .use(collectHeadings)
  .use(rehypeStringify)

function fileToSlug(filename: string): string {
  return path.basename(filename, '.md')
}

async function parseFile(filePath: string): Promise<ParsedContent> {
  const source = await Bun.file(filePath).text()
  const { data, content } = matter(source)
  const result = await processor.process(content)
  const filename = path.basename(filePath)
  const frontmatter = data as Frontmatter
  if (frontmatter.date)
    frontmatter.date = toDateString(frontmatter.date as unknown as string | Date)
  if (frontmatter.updated)
    frontmatter.updated = toDateString(frontmatter.updated as unknown as string | Date)

  return {
    frontmatter,
    html: String(result),
    slug: fileToSlug(filename),
    filename,
    headings: (result.data.headings as TocItem[]) ?? [],
  }
}

export async function listPosts(dir: string): Promise<ParsedContent[]> {
  const glob = new Bun.Glob('*.md')
  const files = [...glob.scanSync(dir)]

  const posts = await Promise.all(files.map((f) => parseFile(`${dir}/${f}`)))
  // Newest first; undated drafts sort to the top
  return posts
    .filter((p) => isPublished(p.frontmatter))
    .sort((a, b) => (b.frontmatter.date ?? '9999').localeCompare(a.frontmatter.date ?? '9999'))
}

export async function loadMarkdownFile(filePath: string): Promise<string> {
  const file = Bun.file(filePath)
  if (!(await file.exists())) return ''
  const { content } = matter(await file.text())
  return String(await processor.process(content))
}

export async function loadPost(dir: string, slug: string): Promise<ParsedContent | null> {
  const glob = new Bun.Glob('*.md')
  const files = [...glob.scanSync(dir)]
  const match = files.find((f) => fileToSlug(f) === slug)
  if (!match) return null
  const post = await parseFile(`${dir}/${match}`)
  return isPublished(post.frontmatter) ? post : null
}
