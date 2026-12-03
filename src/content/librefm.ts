import { logger } from '../logger'

export interface Track {
  artist: string
  title: string
  album: string
  nowPlaying: boolean
  url: string
  ts: number | null
}

export interface ArtistPlays {
  name: string
  url: string
  plays: number
}

export interface DayPlays {
  date: Date // local midnight
  plays: number
}

export interface WeekStats {
  total: number
  days: DayPlays[] // oldest first, today last
  topArtists: ArtistPlays[]
}

export interface LibrefmData {
  nowPlaying: Track | null
  recent: Track[]
  week: WeekStats
}

// GNU FM implements the Last.fm 2.0 API; read methods need no API key
const LIBREFM_API = 'https://libre.fm/2.0/'
const TTL = 5 * 60 * 1000
const WEEK_DAYS = 7
const TOP_ARTISTS = 3
// upper bound on scrobbles counted for the weekly stats (one request)
const WEEK_LIMIT = 1000

const EMPTY: LibrefmData = {
  nowPlaying: null,
  recent: [],
  week: { total: 0, days: [], topArtists: [] },
}

let cache: { data: LibrefmData; ts: number } | null = null

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
}

// GNU FM returns HTML-escaped strings in its JSON; JSX would escape them again
function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === '#') {
      const code =
        entity[1] === 'x' || entity[1] === 'X'
          ? parseInt(entity.slice(2), 16)
          : parseInt(entity.slice(1), 10)
      return Number.isNaN(code) ? match : String.fromCodePoint(code)
    }
    return ENTITIES[entity.toLowerCase()] ?? match
  })
}

function parseTrack(t: any): Track {
  return {
    artist: decodeEntities(t.artist?.['#text'] ?? ''),
    title: decodeEntities(t.name ?? ''),
    album: decodeEntities(t.album?.['#text'] ?? ''),
    nowPlaying: t['@attr']?.nowplaying === 'true',
    url: t.url ?? '',
    ts: t.date?.uts ? parseInt(t.date.uts) : null,
  }
}

// user.getRecentTracks; returns null after logging a failure
async function fetchRecentTracks(
  username: string,
  params: Record<string, string | number>
): Promise<Track[] | null> {
  const query = new URLSearchParams({
    method: 'user.getRecentTracks',
    user: username,
    format: 'json',
    ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])),
  })
  const res = await fetch(`${LIBREFM_API}?${query}`)
  if (!res.ok) {
    const body = (await res.text()).slice(0, 500)
    logger.error('librefm', 'request failed', { status: res.status, body })
    return null
  }

  const json = await res.json()
  // API errors come back as HTTP 200 with an error object
  if (json.error) {
    logger.error('librefm', 'api error', { error: json.error })
    return null
  }

  // a single track is returned as an object rather than an array
  const raw = json.recenttracks?.track ?? []
  return (Array.isArray(raw) ? raw : [raw]).map(parseTrack)
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

// track urls look like /artist/<name>/album/<album>/track/<title>
const artistUrl = (trackUrl: string) => trackUrl.split('/album/')[0].split('/track/')[0]

// days are bucketed in the server's local timezone
function weekStats(tracks: Track[], firstDay: Date): WeekStats {
  const days: DayPlays[] = Array.from({ length: WEEK_DAYS }, (_, i) => ({
    date: new Date(firstDay.getFullYear(), firstDay.getMonth(), firstDay.getDate() + i),
    plays: 0,
  }))
  const artists = new Map<string, ArtistPlays>()

  let total = 0
  for (const t of tracks) {
    if (t.ts === null) continue // now playing, not scrobbled yet
    const day = startOfDay(new Date(t.ts * 1000))
    const bucket = days.find((d) => d.date.getTime() === day.getTime())
    if (!bucket) continue
    bucket.plays++
    total++

    const artist = artists.get(t.artist) ?? { name: t.artist, url: artistUrl(t.url), plays: 0 }
    artist.plays++
    artists.set(t.artist, artist)
  }

  const topArtists = [...artists.values()].sort((a, b) => b.plays - a.plays).slice(0, TOP_ARTISTS)
  return { total, days, topArtists }
}

export async function getLibrefmData(): Promise<LibrefmData> {
  if (cache && Date.now() - cache.ts < TTL) return cache.data

  const username = process.env.LIBREFM_USERNAME ?? ''

  if (!username) {
    logger.warn('librefm', 'missing LIBREFM_USERNAME, skipping request')
    return EMPTY
  }

  try {
    const now = new Date()
    const firstDay = startOfDay(now)
    firstDay.setDate(firstDay.getDate() - (WEEK_DAYS - 1))

    // the latest-tracks request is kept separate so the list still fills after a quiet week
    const [latest, week] = await Promise.all([
      fetchRecentTracks(username, { limit: 6 }),
      fetchRecentTracks(username, {
        from: Math.floor(firstDay.getTime() / 1000),
        limit: WEEK_LIMIT,
      }),
    ])
    if (!latest) return EMPTY

    const nowPlaying = latest[0]?.nowPlaying ? latest[0] : null
    const recent = (nowPlaying ? latest.slice(1) : latest).slice(0, 5)

    const data: LibrefmData = { nowPlaying, recent, week: weekStats(week ?? [], firstDay) }
    cache = { data, ts: Date.now() }
    return data
  } catch (err) {
    logger.error('librefm', 'request failed', { error: String(err) })
    return EMPTY
  }
}
