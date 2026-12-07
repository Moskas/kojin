// Drafts are shown only when SHOW_DRAFTS=1 (set by `bun run dev`)
export const SHOW_DRAFTS = process.env.SHOW_DRAFTS === '1'

export function isPublished(data: { draft?: unknown }): boolean {
  return SHOW_DRAFTS || !data.draft
}
