import type { FC } from 'hono/jsx'
import { Layout } from './layout'
import type { ParsedContent } from '../content/parser'
import type { Photo } from '../content/photos'
import { DraftBadge, Sep, joinNodes } from './text-sep'

const SITE_URL = process.env.SITE_URL ?? 'http://localhost:3000'

type Props = {
  recentPosts: ParsedContent[]
  aboutHtml: string
  recentPhotos: Photo[]
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

// "May 13"; the year is a separate span so narrow tiles can hide it
function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export const Home: FC<Props> = ({ recentPosts, aboutHtml, recentPhotos }) => (
  <Layout
    title="kojin"
    description="Moskas' personal site — writing, notes, projects, and photos."
    ogType="website"
    canonicalUrl={SITE_URL}
  >
    <section class="about">
      <div class="prose" dangerouslySetInnerHTML={{ __html: aboutHtml }} />
    </section>

    <div class="home-sections">
      <section class="home-section">
        <header class="section-header">
          <h2>recent posts</h2>
          <a href="/blog" class="section-more">
            all posts →
          </a>
        </header>
        {recentPosts.length === 0 ? (
          <p class="empty">no posts yet</p>
        ) : (
          <ul class="post-list post-list--compact">
            {recentPosts.map((post) => (
              <li key={post.slug} class="post-item">
                <time dateTime={post.frontmatter.date}>{formatDate(post.frontmatter.date)}</time>
                <Sep text=" - " />
                <span class="post-item-body">
                  <a href={`/blog/${post.slug}`}>{post.frontmatter.title}</a>
                  <DraftBadge draft={post.frontmatter.draft} />
                  {post.frontmatter.tags && post.frontmatter.tags.length > 0 && (
                    <span class="tags">
                      <Sep text=" (" />
                      {joinNodes(
                        post.frontmatter.tags.map((tag) => (
                          <a key={tag} href={`/blog?tag=${tag}`} class="tag">
                            {tag}
                          </a>
                        ))
                      )}
                      <Sep text=")" />
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section class="home-section">
        <header class="section-header">
          <h2>recent photos</h2>
          <a href="/photos" class="section-more">
            all photos →
          </a>
        </header>
        {recentPhotos.length === 0 ? (
          <p class="empty">no photos yet</p>
        ) : (
          <div class="home-photo-strip">
            {joinNodes(
              recentPhotos.map((photo) => (
                <a key={photo.base} href={`/photos/feed#${photo.date}`} class="home-photo">
                  <img
                    src={photo.thumb}
                    alt={photo.date ? `photo from ${formatDate(photo.date)}` : 'recent photo'}
                    loading="lazy"
                    decoding="async"
                  />
                  {photo.date && (
                    <span class="photo-date" aria-hidden="true">
                      {shortDate(photo.date)}
                      <span class="photo-date-year">, {photo.date.slice(0, 4)}</span>
                    </span>
                  )}
                </a>
              )),
              ' | '
            )}
          </div>
        )}
      </section>
    </div>
  </Layout>
)
