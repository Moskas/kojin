import type { FC } from 'hono/jsx'
import { Layout } from '../layout'
import type { BlogrollEntry } from '../../content/blogroll'
import { Sep, Selected, joinNodes } from '../text-sep'

// short form for the meta/og description; the page shows the full text
const META_DESCRIPTION = 'Blogs and personal websites I enjoy reading.'
const DESCRIPTION =
  `${META_DESCRIPTION} I'm bad at writing descriptions, so sorry if some of these sound off, ` +
  `don't do the sites justice, or are missing entirely.`

const EXTERNAL = { target: '_blank', rel: 'noopener noreferrer' }

const BlogrollItem: FC<{ blog: BlogrollEntry; showButton: boolean }> = ({ blog, showButton }) => (
  <li class="blogroll-item">
    {showButton && (
      <a href={blog.url} class="blogroll-button" tabindex={-1} aria-hidden="true" {...EXTERNAL}>
        {blog.button ? (
          <img src={blog.button} alt="" width={88} height={31} loading="lazy" />
        ) : (
          <span class="blogroll-button-ph">{blog.title}</span>
        )}
      </a>
    )}
    <div class="blogroll-body">
      <div class="blogroll-title">
        <a href={blog.url} {...EXTERNAL}>
          {blog.title}
        </a>
        {blog.feed && (
          <>
            <Sep text=" " />
            <a href={blog.feed} class="blogroll-feed" aria-label={`${blog.title} feed`}>
              rss
            </a>
          </>
        )}
      </div>
      {blog.description && <p class="blogroll-description">{blog.description}</p>}
    </div>
  </li>
)

const ButtonsToggle: FC<{ showButtons: boolean }> = ({ showButtons }) => (
  <div class="bookshelf-toolbar">
    <div class="bookshelf-ctl">
      <span class="bookshelf-lab">buttons</span>
      <Sep text=": " />
      {joinNodes(
        [true, false].map((on) => (
          <a
            key={String(on)}
            href={on ? '/blogroll' : '/blogroll?buttons=off'}
            class={`bookshelf-chip${showButtons === on ? ' bookshelf-chip--active' : ''}`}
            aria-current={showButtons === on ? 'true' : undefined}
          >
            {on ? 'on' : 'off'}
            <Selected active={showButtons === on} />
          </a>
        )),
        ' | '
      )}
    </div>
  </div>
)

export const BlogrollPage: FC<{ blogs: BlogrollEntry[]; showButtons: boolean }> = ({
  blogs,
  showButtons,
}) => (
  <Layout title="Blogroll" description={META_DESCRIPTION}>
    <section class="page-header">
      <h1>blogroll</h1>
      <p class="page-description">{DESCRIPTION}</p>
    </section>
    {blogs.length === 0 ? (
      <p class="empty">no blogs yet</p>
    ) : (
      <>
        <ButtonsToggle showButtons={showButtons} />
        <ul class="blogroll-list">
          {blogs.map((blog) => (
            <BlogrollItem key={blog.url} blog={blog} showButton={showButtons} />
          ))}
        </ul>
      </>
    )}
  </Layout>
)
