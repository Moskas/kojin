import { logger } from '../logger'

// one list activity from the AniList feed, or several merged (see mergeRuns)
export interface MediaEntry {
  mediaId: number
  title: string
  // AniList activity wording: 'read chapter', 'watched episode', 'completed', 'dropped', ...
  status: string
  // '13' or a merged range like '11 - 13'; null for status changes such as 'completed'
  progress: string | null
  total: number | null
  siteUrl: string
  coverImage: string
  updatedAt: number
}

// one entry per day with activity; days without activity are omitted
export interface ActivityDay {
  date: number // unix seconds, start of the day as AniList buckets it
  amount: number
  level: number
}

export interface AnilistData {
  anime: MediaEntry[]
  manga: MediaEntry[]
  activity: ActivityDay[]
}

const EMPTY: AnilistData = { anime: [], manga: [], activity: [] }

const ANILIST_API = 'https://graphql.anilist.co'
const TTL = 5 * 60 * 1000
const FETCH_TIMEOUT = 5000

let cache: { data: AnilistData; ts: number } | null = null
let pending: Promise<AnilistData> | null = null
let rateLimitedUntil = 0

const MEDIA_ENTRIES = 5
// enough feed items to fill MEDIA_ENTRIES cards after merging
const FEED_PAGE_SIZE = 25

const FEED_QUERY = `
  query ($userId: Int, $type: ActivityType, $perPage: Int) {
    Page(perPage: $perPage) {
      activities(userId: $userId, type: $type, sort: ID_DESC) {
        ... on ListActivity {
          status
          progress
          createdAt
          media {
            id
            title { romaji english }
            episodes
            chapters
            siteUrl
            coverImage { large }
          }
        }
      }
    }
  }
`

const ACTIVITY_QUERY = `
  query ($userId: Int) {
    User(id: $userId) {
      stats {
        activityHistory { date amount level }
      }
    }
  }
`

// returns the response's `data`, or null after logging a failure
async function query(
  body: string,
  variables: Record<string, unknown>,
  label: string
): Promise<any | null> {
  const res = await fetch(ANILIST_API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query: body, variables }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT),
  })

  if (res.status === 429) {
    const retryAfter = parseInt(res.headers.get('Retry-After') ?? '', 10)
    const retryAfterSeconds = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 60
    rateLimitedUntil = Date.now() + retryAfterSeconds * 1000
    logger.error('anilist', 'rate limited', { query: label, retryAfter: retryAfterSeconds })
    return null
  }

  if (!res.ok) {
    const text = (await res.text()).slice(0, 500)
    logger.error('anilist', 'request failed', { status: res.status, query: label, body: text })
    return null
  }

  return (await res.json()).data ?? null
}

async function fetchActivity(userId: number): Promise<ActivityDay[]> {
  const data = await query(ACTIVITY_QUERY, { userId }, 'activity')
  const history: any[] = data?.User?.stats?.activityHistory ?? []
  return history
    .filter((d) => typeof d.date === 'number')
    .map((d) => ({ date: d.date, amount: d.amount ?? 0, level: d.level ?? 0 }))
}

// '13' -> [13, 13], '11 - 13' -> [11, 13]
function parseRange(progress: string | null): [number, number] | null {
  const m = progress?.match(/^\s*(\d+)(?:\s*-\s*(\d+))?\s*$/)
  if (!m) return null
  const lo = parseInt(m[1])
  return [lo, m[2] ? parseInt(m[2]) : lo]
}

// AniList only merges updates inside the user's merge window; this also merges
// back-to-back progress updates of the same title when nothing else came between them
function mergeRuns(entries: MediaEntry[]): MediaEntry[] {
  const out: MediaEntry[] = []
  for (const entry of entries) {
    const prev = out[out.length - 1]
    const a = prev && parseRange(prev.progress)
    const b = parseRange(entry.progress)
    if (prev && a && b && prev.mediaId === entry.mediaId && prev.status === entry.status) {
      const lo = Math.min(a[0], b[0])
      const hi = Math.max(a[1], b[1])
      // keep the newer entry's timestamp; entries arrive newest first
      out[out.length - 1] = { ...prev, progress: lo === hi ? `${lo}` : `${lo} - ${hi}` }
    } else {
      out.push(entry)
    }
  }
  return out
}

async function fetchFeed(userId: number, type: 'ANIME' | 'MANGA'): Promise<MediaEntry[]> {
  const data = await query(
    FEED_QUERY,
    { userId, type: `${type}_LIST`, perPage: FEED_PAGE_SIZE },
    type.toLowerCase()
  )
  // non-list activities come back as empty objects from the fragment
  const items: any[] = (data?.Page?.activities ?? []).filter((a: any) => a?.media?.id)

  const entries: MediaEntry[] = items.map((a) => ({
    mediaId: a.media.id,
    title: a.media.title?.english || a.media.title?.romaji || '',
    status: a.status ?? '',
    progress: a.progress ?? null,
    total: type === 'ANIME' ? (a.media.episodes ?? null) : (a.media.chapters ?? null),
    siteUrl: a.media.siteUrl ?? '',
    coverImage: a.media.coverImage?.large ?? '',
    updatedAt: a.createdAt ?? 0,
  }))

  return mergeRuns(entries).slice(0, MEDIA_ENTRIES)
}

async function doFetch(userId: number): Promise<AnilistData> {
  try {
    const [anime, manga, activity] = await Promise.all([
      fetchFeed(userId, 'ANIME'),
      fetchFeed(userId, 'MANGA'),
      fetchActivity(userId),
    ])

    const data: AnilistData = { anime, manga, activity }
    cache = { data, ts: Date.now() }
    return data
  } catch (err) {
    logger.error('anilist', 'request failed', { error: String(err) })
    return EMPTY
  }
}

export async function getAnilistData(): Promise<AnilistData> {
  if (cache && Date.now() - cache.ts < TTL) return cache.data

  const userId = parseInt(process.env.ANILIST_USER_ID ?? '0')
  if (!userId) return EMPTY

  if (Date.now() < rateLimitedUntil) return cache?.data ?? EMPTY

  pending ??= doFetch(userId).finally(() => {
    pending = null
  })
  // serve stale data while refreshing; only the first request waits for AniList
  return cache?.data ?? pending
}
