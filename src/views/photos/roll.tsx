import type { FC } from 'hono/jsx'
import { Layout } from '../layout'
import type { DayEntry, PhotoExif } from '../../content/photos'
import { Sep, joinNodes } from '../text-sep'
import { PhotoNav, formatPhotoDate } from './nav'

const SITE_URL = process.env.SITE_URL ?? 'http://localhost:3000'

type Props = { days: DayEntry[]; activeTag?: string }

function exifString(exif: PhotoExif): string {
  return [
    exif.camera,
    [exif.focalLength, exif.aperture, exif.shutterSpeed, exif.iso ? `ISO ${exif.iso}` : undefined]
      .filter(Boolean)
      .join('  '),
  ]
    .filter(Boolean)
    .join('  —  ')
}

export const PhotoRoll: FC<Props> = ({ days, activeTag }) => (
  <Layout
    title="Photos feed"
    description="A photo journal."
    ogType="website"
    canonicalUrl={`${SITE_URL}/photos/feed`}
    ogImage={days[0]?.photos[0] ? `${SITE_URL}${days[0].photos[0].medium}` : undefined}
    feedUrl="/photos/feed.xml"
  >
    <section class="page-header">
      <h1>photos</h1>
    </section>

    <PhotoNav active="feed" />

    {activeTag && (
      <p class="tag-filter-info">
        tagged <span class="tag active">{activeTag}</span> [{days.length}]{' '}
        <a href="/photos/feed">clear</a>
      </p>
    )}

    {days.length === 0 ? (
      <p class="empty">no photos yet</p>
    ) : (
      <div class="photo-roll">
        {days.map((day) => (
          <article key={day.date} id={day.date} class="roll-day">
            {day.photos.length > 0 && (
              <div class="roll-strip">
                {joinNodes(
                  day.photos.map((photo, i) => (
                    <a
                      key={photo.base}
                      href={photo.medium}
                      class="roll-photo"
                      data-alt={photo.base}
                      data-exif={photo.exif ? exifString(photo.exif) : ''}
                    >
                      <img
                        src={photo.thumb}
                        alt={`${day.title ?? 'photo'} (${i + 1} of ${day.photos.length}), ${formatPhotoDate(day.date)}`}
                        loading="lazy"
                        decoding="async"
                      />
                    </a>
                  )),
                  ' | '
                )}
              </div>
            )}

            {day.title ? (
              <>
                <div class="roll-caption">
                  <h2 class="roll-title">{day.title}</h2>
                  <Sep text=" - " />
                  <time dateTime={day.date}>{formatPhotoDate(day.date)}</time>
                </div>
                {day.noteHtml && (
                  <div
                    class="roll-note roll-note--dim"
                    dangerouslySetInnerHTML={{ __html: day.noteHtml }}
                  />
                )}
              </>
            ) : (
              <div class="roll-caption">
                {day.noteHtml && (
                  <>
                    <div class="roll-note" dangerouslySetInnerHTML={{ __html: day.noteHtml }} />
                    <Sep text=" - " />
                  </>
                )}
                <time dateTime={day.date}>{formatPhotoDate(day.date)}</time>
              </div>
            )}

            {day.tags.length > 0 && (
              <div class="roll-tags">
                {joinNodes(
                  day.tags.map((tag) => (
                    <a
                      key={tag}
                      href={`/photos?tag=${encodeURIComponent(tag)}`}
                      class={`tag${activeTag === tag ? ' active' : ''}`}
                    >
                      {tag}
                    </a>
                  )),
                  ' '
                )}
              </div>
            )}
          </article>
        ))}
      </div>
    )}

    <script src="/static/js/lightbox.js"></script>
  </Layout>
)
