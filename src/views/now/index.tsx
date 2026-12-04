import type { FC } from 'hono/jsx'
import { Layout } from '../layout'
import type { ListenbrainzData, Track, WeekStats } from '../../content/listenbrainz'
import type { ActivityDay, AnilistData, MediaEntry } from '../../content/anilist'
import { Sep } from '../text-sep'

type Props = {
  nowHtml: string
  updated: string
  listenbrainz: ListenbrainzData
  anilist: AnilistData
}

function timeAgo(unixSecs: number): string {
  const diff = Math.floor(Date.now() / 1000) - unixSecs
  if (diff < 60) return 'just now'
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  if (diff < 2592000) return `${Math.floor(diff / 86400)}d ago`
  return `${Math.floor(diff / 2592000)}mo ago`
}

// external link with a full-text tooltip; plain text when there is no url
// (listens without MusicBrainz IDs have nothing to link to)
const MaybeLink: FC<{ class: string; href: string; text: string }> = (props) =>
  props.href ? (
    <a
      class={props.class}
      href={props.href}
      title={props.text}
      target="_blank"
      rel="noopener noreferrer"
    >
      {props.text}
    </a>
  ) : (
    <span class={props.class} title={props.text}>
      {props.text}
    </span>
  )

const TrackItem: FC<{ track: Track }> = ({ track }) => (
  <li class="now-track">
    <MaybeLink class="now-track-title" href={track.url} text={track.title} />
    <Sep text=" — " />
    <span class="now-track-artist" title={track.artist}>
      {track.artist}
    </span>
    {(track.nowPlaying || track.ts) && <Sep text=" - " />}
    {track.nowPlaying ? (
      <span class="now-track-time now-playing-badge">[live]</span>
    ) : (
      track.ts && <span class="now-track-time">{timeAgo(track.ts)}</span>
    )}
  </li>
)

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

// top artists plus one horizontal bar per day; bars are CSS only, so text
// browsers see "Thu 31"
const WeekSummary: FC<{ week: WeekStats }> = ({ week }) => {
  const max = Math.max(1, ...week.days.map((d) => d.plays))
  return (
    <>
      <h3 class="now-media-label">top artists · last 7 days</h3>
      <ul class="now-track-list">
        {week.topArtists.map((a) => (
          <li key={a.name} class="now-track">
            <MaybeLink class="now-track-title" href={a.url} text={a.name} />
            <Sep text=" - " />
            <span class="now-track-time">{plural(a.plays, 'play')}</span>
          </li>
        ))}
      </ul>

      <h3 class="now-media-label">listens · last 7 days · {week.total} total</h3>
      <ul class="now-bars">
        {week.days.map((d, i) => {
          const today = i === week.days.length - 1
          const date = d.date.toLocaleDateString('en-US', {
            weekday: 'long',
            month: 'short',
            day: 'numeric',
          })
          return (
            <li
              key={d.date.getTime()}
              class={today ? 'now-bar now-bar--today' : 'now-bar'}
              title={`${date} · ${plural(d.plays, 'listen')}`}
            >
              <span class="now-bar-label">
                {d.date.toLocaleDateString('en-US', { weekday: 'short' })}
              </span>
              <Sep text=" " />
              <span class="now-bar-track" aria-hidden="true">
                <span
                  class="now-bar-fill"
                  style={`width: ${Math.round((d.plays / max) * 1000) / 10}%`}
                />
              </span>
              <span class="now-bar-value">{d.plays}</span>
            </li>
          )
        })}
      </ul>
    </>
  )
}

// chip label and colour modifier per AniList activity status; unknown statuses
// show the raw wording on the neutral chip
const STATUS_CHIP: Record<string, { label: string; modifier?: string }> = {
  'watched episode': { label: 'watching', modifier: 'current' },
  'read chapter': { label: 'reading', modifier: 'current' },
  'rewatched episode': { label: 'rewatching', modifier: 'current' },
  'reread chapter': { label: 'rereading', modifier: 'current' },
  completed: { label: 'completed', modifier: 'completed' },
  rewatched: { label: 'rewatched', modifier: 'completed' },
  reread: { label: 'reread', modifier: 'completed' },
  'paused watching': { label: 'on hold', modifier: 'paused' },
  'paused reading': { label: 'on hold', modifier: 'paused' },
  dropped: { label: 'dropped', modifier: 'dropped' },
  'plans to watch': { label: 'plan to watch' },
  'plans to read': { label: 'plan to read' },
}

const statusChip = (status: string) => STATUS_CHIP[status] ?? { label: status }

function progressLabel(entry: MediaEntry, type: 'anime' | 'manga'): string | null {
  if (!entry.progress) return null
  const unit = type === 'anime' ? 'Ep.' : 'Ch.'
  // total only for a single number; '11 - 13/73' reads ambiguously
  const single = /^\d+$/.test(entry.progress)
  return single && entry.total
    ? `${unit} ${entry.progress}/${entry.total}`
    : `${unit} ${entry.progress}`
}

const MediaItem: FC<{ entry: MediaEntry; type: 'anime' | 'manga' }> = ({ entry, type }) => {
  const progress = progressLabel(entry, type)
  const time = entry.updatedAt > 0 ? timeAgo(entry.updatedAt) : null
  const chip = statusChip(entry.status)
  return (
    <li class="now-media-item">
      <a
        class="now-media-cover"
        href={entry.siteUrl}
        title={entry.title}
        target="_blank"
        rel="noopener noreferrer"
        tabindex={-1}
        aria-hidden="true"
      >
        {entry.coverImage && (
          <img src={entry.coverImage} alt={`${entry.title} cover`} loading="lazy" />
        )}
        <span class={chip.modifier ? `now-chip now-chip--${chip.modifier}` : 'now-chip'}>
          {chip.label}
        </span>
      </a>
      <Sep text=" " />
      <a
        class="now-media-title"
        href={entry.siteUrl}
        title={entry.title}
        target="_blank"
        rel="noopener noreferrer"
      >
        {entry.title}
      </a>
      <p class="now-media-meta">
        <span class="visually-hidden">{chip.label} · </span>
        {progress && <span class="now-media-progress">{progress}</span>}
        {progress && time && <Sep text=" · " />}
        {time && <span class="now-media-time">{time}</span>}
      </p>
    </li>
  )
}

const MediaGrid: FC<{ label: string; entries: MediaEntry[]; type: 'anime' | 'manga' }> = ({
  label,
  entries,
  type,
}) => (
  <>
    <h3 class="now-media-label">{label}</h3>
    {entries.length === 0 ? (
      <p class="empty">no activity this week</p>
    ) : (
      <ul class="now-media-grid">
        {entries.map((e, i) => (
          <MediaItem key={i} entry={e} type={type} />
        ))}
      </ul>
    )}
  </>
)

const DAY_SECS = 24 * 60 * 60
const ACTIVITY_WINDOW_SECS = 7 * DAY_SECS
const HISTORY_WEEKS = 26

const dayKey = (unixSecs: number) => new Date(unixSecs * 1000).toISOString().slice(0, 10)

const formatDay = (unixSecs: number) =>
  new Date(unixSecs * 1000).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })

// AniList levels seen in practice are 1, 3, 5, 7, ...; fold them onto four shades
const shade = (level: number) => (level <= 1 ? 1 : level <= 3 ? 2 : level <= 5 ? 3 : 4)

// one column per week (Monday first), the current week last, like AniList's graph
const ActivityGraph: FC<{ days: ActivityDay[] }> = ({ days }) => {
  // AniList timestamps sit near midnight in the user's timezone; noon lands on the right UTC day
  const byDay = new Map(days.map((d) => [dayKey(d.date + DAY_SECS / 2), d]))

  const today = new Date()
  today.setUTCHours(0, 0, 0, 0)
  const todaySecs = today.getTime() / 1000
  const weekday = (today.getUTCDay() + 6) % 7
  const start = todaySecs - (weekday + (HISTORY_WEEKS - 1) * 7) * DAY_SECS

  const cells = []
  let total = 0
  for (let t = start; t <= todaySecs; t += DAY_SECS) {
    const day = byDay.get(dayKey(t))
    const amount = day?.amount ?? 0
    total += amount
    const label =
      amount > 0
        ? `${formatDay(t)} · ${amount} ${amount === 1 ? 'update' : 'updates'}`
        : `${formatDay(t)} · no activity`
    cells.push(
      <span
        key={t}
        class={
          day ? `now-activity-cell now-activity-cell--${shade(day.level)}` : 'now-activity-cell'
        }
        title={label}
      />
    )
  }

  const summary = `${total} ${total === 1 ? 'update' : 'updates'} in the last ${HISTORY_WEEKS} weeks`
  return (
    <>
      <h3 class="now-media-label">activity</h3>
      <div class="now-activity">
        <div class="now-activity-grid" role="img" aria-label={summary}>
          {cells}
        </div>
        <p class="now-activity-footer">
          <span>{summary}</span>
          <span class="now-activity-legend" aria-hidden="true">
            less
            <span class="now-activity-cell" />
            <span class="now-activity-cell now-activity-cell--1" />
            <span class="now-activity-cell now-activity-cell--2" />
            <span class="now-activity-cell now-activity-cell--3" />
            <span class="now-activity-cell now-activity-cell--4" />
            more
          </span>
        </p>
      </div>
    </>
  )
}

const recentActivity = (entries: MediaEntry[]) => {
  const cutoff = Math.floor(Date.now() / 1000) - ACTIVITY_WINDOW_SECS
  return entries.filter((e) => e.updatedAt >= cutoff)
}

export const NowPage: FC<Props> = ({ nowHtml, updated, listenbrainz, anilist }) => {
  const tracks = listenbrainz.nowPlaying
    ? [listenbrainz.nowPlaying, ...listenbrainz.recent]
    : listenbrainz.recent
  return (
    <Layout title="Now">
      <section class="page-header">
        <h1>now</h1>
        {updated && <p class="page-description">updated {updated}</p>}
      </section>

      <div class="prose now-text" dangerouslySetInnerHTML={{ __html: nowHtml }} />

      {tracks.length > 0 && (
        <section class="now-section">
          <h2 class="now-section-title">
            <a href="https://listenbrainz.org/user/Moskas/">listenbrainz</a>
          </h2>
          <div class="now-listen">
            {listenbrainz.week.total > 0 && (
              <div class="now-listen-side">
                <WeekSummary week={listenbrainz.week} />
              </div>
            )}
            <ul class="now-track-list">
              {tracks.map((t, i) => (
                <TrackItem key={i} track={t} />
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* nothing at all means AniList is unconfigured or the requests failed */}
      {(anilist.anime.length > 0 || anilist.manga.length > 0 || anilist.activity.length > 0) && (
        <section class="now-section">
          <h2 class="now-section-title">
            <a href="https://anilist.co/user/Moskas/">anilist</a>
          </h2>
          {anilist.activity.length > 0 && <ActivityGraph days={anilist.activity} />}
          <MediaGrid label="anime" entries={recentActivity(anilist.anime)} type="anime" />
          <MediaGrid label="manga" entries={recentActivity(anilist.manga)} type="manga" />
        </section>
      )}
    </Layout>
  )
}
