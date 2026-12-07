// Scaffolds a draft: bun run new <blog|note|travel> ...
import { existsSync, mkdirSync } from 'fs'
import path from 'path'

const USAGE = `usage:
  bun run new blog "Title"
  bun run new note "Title"
  bun run new travel <country> <city> [YYYY-MM-DD]`

const CONTENT_DIR = `${process.cwd()}/content`

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

// Travel directories use underscores, e.g. czech_republic
function dirName(text: string): string {
  return slugify(text).replace(/-/g, '_')
}

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

// YAML double-quoted string, so titles with colons or quotes stay valid
function quote(text: string): string {
  return JSON.stringify(text)
}

async function create(filePath: string, body: string): Promise<void> {
  if (existsSync(filePath)) fail(`already exists: ${path.relative(process.cwd(), filePath)}`)
  mkdirSync(path.dirname(filePath), { recursive: true })
  await Bun.write(filePath, body)
  console.log(`created ${path.relative(process.cwd(), filePath)}`)
}

function requireSlug(title: string | undefined): { title: string; slug: string } {
  if (!title?.trim()) fail(USAGE)
  const slug = slugify(title)
  if (!slug) fail(`cannot derive a slug from "${title}"`)
  return { title: title.trim(), slug }
}

const [kind, ...args] = process.argv.slice(2)

switch (kind) {
  case 'blog': {
    const { title, slug } = requireSlug(args.join(' '))
    await create(
      `${CONTENT_DIR}/blog/${slug}.md`,
      `---
title: ${quote(title)}
date: ${today()}
tags: []
description: ""
draft: true
---

`
    )
    break
  }
  case 'note': {
    const { title, slug } = requireSlug(args.join(' '))
    await create(
      `${CONTENT_DIR}/garden/${slug}.md`,
      `---
title: ${quote(title)}
tags: []
status: draft
created: ${today()}
draft: true
---

`
    )
    break
  }
  case 'travel': {
    const [country, city, date = today()] = args
    if (!country || !city) fail(USAGE)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail(`date must be YYYY-MM-DD, got "${date}"`)
    await create(
      `${CONTENT_DIR}/travel/${dirName(country)}/${dirName(city)}/${date}/_note.md`,
      `---
description: ""
draft: true
---
`
    )
    break
  }
  default:
    fail(USAGE)
}
