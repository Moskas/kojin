import { logger } from '../logger'

export interface Track {
  artist: string // full credit, e.g. "Artist feat. Guest"
  primaryArtist: string // first credited artist; used for the top artists count
  artistUrl: string // MusicBrainz artist page, or '' when the listen is unmapped
  title: string
  album: string
  nowPlaying: boolean
  url: string // MusicBrainz recording page, or '' when the listen is unmapped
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

export interface ListenbrainzData {
  nowPlaying: Track | null
  recent: Track[]
  week: WeekStats
}

// public listens need no token
const LISTENBRAINZ_API = 'https://api.listenbrainz.org/1'
const MUSICBRAINZ = 'https://musicbrainz.org'
const TTL = 5 * 60 * 1000
const FETCH_TIMEOUT = 5000
const RECENT = 8
// a scrobble this recent that matches the playing-now track is the same play, not a repeat
const NOW_PLAYING_OVERLAP = 15 * 60
const WEEK_DAYS = 7
const TOP_ARTISTS = 3
// the API's per-request maximum; listens beyond it are not counted in the weekly stats
const WEEK_LIMIT = 1000

const EMPTY: ListenbrainzData = {
  nowPlaying: null,
  recent: [],
  week: { total: 0, days: [], topArtists: [] },
}

let cache: { data: ListenbrainzData; ts: number } | null = null
let pending: Promise<ListenbrainzData> | null = null

function parseListen(l: any): Track {
  const meta = l.track_metadata ?? {}
  const mapping = meta.mbid_mapping ?? {}
  const info = meta.additional_info ?? {}

  const firstArtist = mapping.artists?.[0]
  const artistMbid: string | undefined = firstArtist?.artist_mbid ?? info.artist_mbids?.[0]
  const recordingMbid: string | undefined = mapping.recording_mbid ?? info.recording_mbid
  const artist: string = meta.artist_name ?? ''

  return {
    artist,
    primaryArtist: firstArtist?.artist_credit_name || artist,
    artistUrl: artistMbid ? `${MUSICBRAINZ}/artist/${artistMbid}` : '',
    title: meta.track_name ?? '',
    album: meta.release_name ?? '',
    nowPlaying: l.playing_now === true,
    url: recordingMbid ? `${MUSICBRAINZ}/recording/${recordingMbid}` : '',
    ts: typeof l.listened_at === 'number' ? l.listened_at : null,
  }
}

// returns the listens in the response payload, or null after logging a failure
async function fetchListens(path: string, params: Record<string, number> = {}) {
  const query = new URLSearchParams(
    Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)]))
  )
  const res = await fetch(`${LISTENBRAINZ_API}${path}?${query}`, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT),
  })
  if (!res.ok) {
    const body = (await res.text()).slice(0, 500)
    logger.error('listenbrainz', 'request failed', { path, status: res.status, body })
    return null
  }
  const json = await res.json()
  const listens: any[] = json.payload?.listens ?? []
  return dedupe(listens.map(parseListen))
}

const sameTrack = (a: Track, b: Track) =>
  a.title.toLowerCase() === b.title.toLowerCase() &&
  a.artist.toLowerCase() === b.artist.toLowerCase()

// the same play can arrive from several clients (e.g. a live scrobbler and the Last.fm
// importer) with one timestamp and different capitalisation; keep one, preferring a mapped one
function dedupe(tracks: Track[]): Track[] {
  const out: Track[] = []
  for (const t of tracks) {
    const i = out.findIndex((o) => o.ts !== null && o.ts === t.ts && sameTrack(o, t))
    if (i === -1) out.push(t)
    else if (!out[i].url && t.url) out[i] = t
  }
  return out
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

// days are bucketed in the server's local timezone
function weekStats(tracks: Track[], firstDay: Date): WeekStats {
  const days: DayPlays[] = Array.from({ length: WEEK_DAYS }, (_, i) => ({
    date: new Date(firstDay.getFullYear(), firstDay.getMonth(), firstDay.getDate() + i),
    plays: 0,
  }))
  const artists = new Map<string, ArtistPlays>()

  let total = 0
  for (const t of tracks) {
    if (t.ts === null) continue
    const day = startOfDay(new Date(t.ts * 1000))
    const bucket = days.find((d) => d.date.getTime() === day.getTime())
    if (!bucket) continue
    bucket.plays++
    total++

    const name = t.primaryArtist
    const artist = artists.get(name) ?? { name, url: t.artistUrl, plays: 0 }
    artist.plays++
    artists.set(name, artist)
  }

  const topArtists = [...artists.values()].sort((a, b) => b.plays - a.plays).slice(0, TOP_ARTISTS)
  return { total, days, topArtists }
}

export async function getListenbrainzData(): Promise<ListenbrainzData> {
  if (cache && Date.now() - cache.ts < TTL) return cache.data

  const username = process.env.LISTENBRAINZ_USERNAME ?? ''

  if (!username) {
    logger.warn('listenbrainz', 'missing LISTENBRAINZ_USERNAME, skipping request')
    return EMPTY
  }

  pending ??= doFetch(username).finally(() => {
    pending = null
  })
  // serve stale data while refreshing; only the first request waits for ListenBrainz
  return cache?.data ?? pending
}

async function doFetch(username: string): Promise<ListenbrainzData> {
  try {
    const user = `/user/${encodeURIComponent(username)}`
    const firstDay = startOfDay(new Date())
    firstDay.setDate(firstDay.getDate() - (WEEK_DAYS - 1))

    // the latest-listens request is kept separate so the list still fills after a quiet week
    const [playing, latest, week] = await Promise.all([
      fetchListens(`${user}/playing-now`),
      // headroom for duplicates and the playing-now overlap dropped below
      fetchListens(`${user}/listens`, { count: RECENT * 2 + 1 }),
      fetchListens(`${user}/listens`, {
        min_ts: Math.floor(firstDay.getTime() / 1000),
        count: WEEK_LIMIT,
      }),
    ])
    if (!latest) return EMPTY

    const nowPlaying = playing?.[0] ?? null
    const now = Math.floor(Date.now() / 1000)
    // playing-now lasts until the track ends, but it is usually scrobbled halfway through
    const overlaps =
      nowPlaying !== null &&
      latest[0] !== undefined &&
      sameTrack(latest[0], nowPlaying) &&
      now - (latest[0].ts ?? 0) < NOW_PLAYING_OVERLAP

    const data: ListenbrainzData = {
      nowPlaying,
      recent: (overlaps ? latest.slice(1) : latest).slice(0, RECENT),
      week: weekStats(week ?? [], firstDay),
    }
    cache = { data, ts: Date.now() }
    return data
  } catch (err) {
    logger.error('listenbrainz', 'request failed', { error: String(err) })
    return EMPTY
  }
}
