# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Development environment

This project requires Bun and system `vips` (for sharp). Both are provided via the Nix flake — always work inside the devshell:

```
nix develop        # enter the shell (direnv does this automatically via .envrc)
bun run dev        # start server with file watching on http://localhost:3000 (drafts shown)
bun run new blog "Title"   # scaffold a draft; also: note "Title", travel <country> <city> [date]
bun run build      # compile to a single binary: ./kojin
bun run start      # run without watch
bun run lint       # typecheck
nix fmt            # format (same as `bun run format`)
nix run .#subset-cjk-font   # rebuild src/static/fonts/unifont-jp.woff2 after adding Japanese/Korean text
```

Japanese/Korean text falls back to a subset of GNU Unifont JP (pinned in `flake.nix`) containing
only the kana plus the CJK/Hangul characters found in `content/` and `src/views/`. Characters
missing from the subset render in a system font until the subset is rebuilt.

Formatting is driven by `treefmt.toml`: prettier (`.prettierrc.json`: 2 spaces, single quotes, no semicolons, 100 cols) for ts/tsx/js/css/json, nixfmt for `.nix`. `content/` is excluded.

The server must be started from the project root because content paths are resolved with `process.cwd()`.

## NixOS / sharp

The flake `shellHook` sets `LD_LIBRARY_PATH` to expose `libstdc++.so.6` and `libvips`. Without this, the sharp prebuilt binary fails to load. Do not remove those exports.

## Architecture

The server is a Hono app (`src/server.tsx`) that:
1. Calls `buildIndexes()` at startup — clears and rebuilds the SQLite FTS5 search index and backlink table from all content on disk.
2. Mounts route modules under their URL prefixes.
3. Serves `src/static/` directly via `serveStatic`.

### Route → view → content layer

Each section follows the same pattern:

```
src/routes/<section>.tsx   — Hono route handlers, calls content functions, renders views
src/views/<section>/       — Hono JSX components (server-rendered, no client JS framework)
src/content/<section>.ts   — reads/parses files from content/, returns typed structs
```

### Content directories

```
content/blog/       slug.md              frontmatter: title, date, tags[], draft, description
content/garden/     slug.md              frontmatter: title, tags[], created, updated, status (draft|wip|complete), description, draft
content/photos/     YYYY-MM-DD/          one directory per day; drop JPEGs in; _note.md optional (frontmatter: tags[])
content/projects/   slug.md              frontmatter: title, description, tech[], url, source, status, year
content/about.md                         rendered on the home page
```

### Slugs

- Blog: filename `my-post.md` → URL slug `my-post`; posts are ordered by frontmatter `date`
- Garden: filename `note-name.md` → URL slug `note-name`
- Photos: directory name is the date (`YYYY-MM-DD`); used as the cache key

### Drafts

`draft: true` in the frontmatter of a blog post, garden note or travel entry `_note.md` hides it
everywhere (lists, detail pages, feed, sitemap, search, backlinks, wiki-link peeks, travel images)
unless `SHOW_DRAFTS=1`. `bun run dev` sets it; `start` and the compiled binary do not. The check
lives in `src/content/drafts.ts` (`isPublished`). Garden `status: draft` is unrelated: a public
growth stage. `bun run new` (`scripts/new.ts`) scaffolds drafts.

### Database (`src/db/index.ts`)

SQLite via `bun:sqlite`, file `kojin.db` (gitignored). Two tables:

- `search` — FTS5 virtual table, rebuilt on every server start via `buildIndexes()`
- `backlinks(source, target)` — populated by `buildIndexes()` (regex scan) and also live by the `wikiLinksPlugin` during note renders

### Image processing (`src/content/images.ts`)

Shared by photos and travels. sharp renders on first request and caches to `cache/photos/<date>/`
and `cache/travels/<country>/<city>/<date>/` (gitignored):
- `thumb-<base>.webp` — grid image: 600px tall, natural width, WebP q80
- `medium-<base>.webp` — lightbox/og/feed image: 1600px wide, WebP q87

The `/photos/img/...` and `/travels/img/...` routes validate path segments, regenerate a variant if
it is missing or its mtime differs from the original's, and respond via `src/routes/images.ts`
(one-day max-age plus `Last-Modified` revalidation). Changing how a variant is rendered requires a
new variant name or clearing `cache/`, since staleness is only tracked against the original.

### Garden wiki-links

`[[target-slug]]` and `[[target-slug|display text]]` syntax is handled by `wikiLinksPlugin` in `src/content/garden.ts`, a custom remark plugin that rewrites text nodes into link nodes and records backlinks in SQLite.

### JSX

All views use Hono JSX (`jsxImportSource: "hono/jsx"` in `tsconfig.json`). HTML attributes use standard HTML names (`class`, not `className`). `dangerouslySetInnerHTML={{ __html: ... }}` is used to inject remark-rendered HTML — the author controls all content so this is intentional.

### Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP listen port |
| `DB_PATH` | `kojin.db` | SQLite file path |
| `SITE_URL` | `http://localhost:3000` | Used in Atom feed |
| `SITE_AUTHOR` | `kojin` | Used in Atom feed |
| `LISTENBRAINZ_USERNAME` | — | ListenBrainz username (now page) |
| `ANILIST_USER_ID` | — | AniList numeric user ID (now page) |
| `SHOW_DRAFTS` | — | `1` shows drafts (set by `bun run dev`) |

## Deployment

`bun run build` produces a binary that still loads sharp from `node_modules/` at runtime. Copy `kojin` + `content/` + `src/static/` + `node_modules/` to the server, keeping `src/static/` at that relative path. On NixOS, `LD_LIBRARY_PATH` must also expose `libstdc++.so.6`. `deploy/kojin.service` and `deploy/nginx.conf` are templates — replace `yourdomain.com` and fill env vars before use.
