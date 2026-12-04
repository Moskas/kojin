import type { FC } from 'hono/jsx'
import { Layout } from '../layout'
import type { DayEntry } from '../../content/photos'
import { Selected, joinNodes } from '../text-sep'
import { PhotoNav, formatPhotoDate } from './nav'

const SITE_URL = process.env.SITE_URL ?? 'http://localhost:3000'

type Props = {
  days: DayEntry[]
  activeTag?: string
  tagCounts: Record<string, number>
}

export const PhotoIndex: FC<Props> = ({ days, activeTag, tagCounts }) => {
  const tags = Object.keys(tagCounts).sort()
  const photos = days.flatMap((day) =>
    day.photos.map((photo) => ({ ...photo, date: day.date, title: day.title }))
  )

  return (
    <Layout
      title="Photos"
      description="A photo journal."
      ogType="website"
      canonicalUrl={`${SITE_URL}/photos`}
      ogImage={photos[0] ? `${SITE_URL}${photos[0].medium}` : undefined}
      feedUrl="/photos/feed.xml"
    >
      <section class="page-header">
        <h1>photos</h1>
      </section>

      <PhotoNav active="index" />

      {tags.length > 0 && (
        <details class="photo-tags" open>
          <summary>tags</summary>
          <div class="photo-tags-list">
            {joinNodes(
              tags.map((tag) => (
                <a
                  key={tag}
                  href={activeTag === tag ? '/photos' : `/photos?tag=${encodeURIComponent(tag)}`}
                  class={`tag${activeTag === tag ? ' active' : ''}`}
                  aria-current={activeTag === tag ? 'true' : undefined}
                >
                  {tag}
                  <Selected active={activeTag === tag} />
                </a>
              )),
              ' '
            )}
          </div>
        </details>
      )}

      {activeTag && (
        <p class="tag-filter-info">
          tagged <span class="tag active">{activeTag}</span> [{photos.length}]{' '}
          <a href="/photos">clear</a>
        </p>
      )}

      {photos.length === 0 ? (
        <p class="empty">no photos yet</p>
      ) : (
        <div class="photo-grid">
          {photos.map((photo) => (
            <a
              key={`${photo.date}/${photo.base}`}
              href={`/photos/feed${activeTag ? `?tag=${encodeURIComponent(activeTag)}` : ''}#${photo.date}`}
              class="photo-grid-item"
            >
              <img
                src={photo.thumb}
                alt={photo.title ?? `photo from ${formatPhotoDate(photo.date)}`}
                loading="lazy"
                decoding="async"
              />
            </a>
          ))}
        </div>
      )}
    </Layout>
  )
}
