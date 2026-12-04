import type { FC } from 'hono/jsx'
import { joinNodes } from '../text-sep'

type Props = { active: 'index' | 'feed' }

export function formatPhotoDate(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

export const PhotoNav: FC<Props> = ({ active }) => (
  <nav class="photo-nav" aria-label="Photos">
    {joinNodes(
      [
        { key: 'index', href: '/photos', label: 'index' },
        { key: 'feed', href: '/photos/feed', label: 'feed' },
        { key: 'rss', href: '/photos/feed.xml', label: 'rss' },
      ].map((item) => (
        <a
          key={item.key}
          href={item.href}
          class={active === item.key ? 'active' : undefined}
          aria-current={active === item.key ? 'page' : undefined}
        >
          {item.label}
        </a>
      )),
      ' | '
    )}
  </nav>
)
