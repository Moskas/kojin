import { logger } from '../logger'

export interface Track {
  artist: string
  title: string
  album: string
  nowPlaying: boolean
  url: string
  ts: number | null
}

export interface LibrefmData {
  nowPlaying: Track | null
  recent: Track[]
}

// GNU FM implements the Last.fm 2.0 API; read methods need no API key
const LIBREFM_API = 'https://libre.fm/2.0/'
const TTL = 5 * 60 * 1000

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

export async function getLibrefmData(): Promise<LibrefmData> {
  if (cache && Date.now() - cache.ts < TTL) return cache.data

  const username = process.env.LIBREFM_USERNAME ?? ''

  if (!username) {
    logger.warn('librefm', 'missing LIBREFM_USERNAME, skipping request')
    return { nowPlaying: null, recent: [] }
  }

  try {
    const url = `${LIBREFM_API}?method=user.getRecentTracks&user=${encodeURIComponent(username)}&format=json&limit=6`
    const res = await fetch(url)
    if (!res.ok) {
      const body = (await res.text()).slice(0, 500)
      logger.error('librefm', 'request failed', { status: res.status, body })
      return { nowPlaying: null, recent: [] }
    }

    const json = await res.json()
    // API errors come back as HTTP 200 with an error object
    if (json.error) {
      logger.error('librefm', 'api error', { error: json.error })
      return { nowPlaying: null, recent: [] }
    }

    // a single track is returned as an object rather than an array
    const raw = json.recenttracks?.track ?? []
    const tracks: any[] = Array.isArray(raw) ? raw : [raw]

    const all = tracks.map(parseTrack)
    const nowPlaying = all[0]?.nowPlaying ? all[0] : null
    const recent = (nowPlaying ? all.slice(1) : all).slice(0, 5)

    const data: LibrefmData = { nowPlaying, recent }
    cache = { data, ts: Date.now() }
    return data
  } catch (err) {
    logger.error('librefm', 'request failed', { error: String(err) })
    return { nowPlaying: null, recent: [] }
  }
}
