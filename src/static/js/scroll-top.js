;(function () {
  const btn = document.getElementById('scroll-top')
  const header = document.querySelector('body > header')
  if (!btn || !header) return

  // bottom-of-page links the button must not cover: prev/next post nav and the footer
  const obstacles = document.querySelectorAll('.post-nav, body > footer')

  // show the button once the site navbar has scrolled out of view
  new IntersectionObserver(([entry]) => {
    btn.classList.toggle('visible', !entry.isIntersecting)
  }).observe(header)

  function avoidObstacles() {
    btn.style.bottom = ''
    const b = btn.getBoundingClientRect()
    let lift = 0
    for (const el of obstacles) {
      const r = el.getBoundingClientRect()
      // in the wide-screen gutter the button sits beside these, only push it on narrow screens
      if (b.right <= r.left || b.left >= r.right) continue
      // once the element scrolls into view, lift the button above its top edge
      lift = Math.max(lift, window.innerHeight - r.top)
    }
    if (lift <= 0) return
    const gap = parseFloat(getComputedStyle(btn).getPropertyValue('--scroll-top-gap')) || 24
    btn.style.bottom = lift + gap + 'px'
  }

  btn.addEventListener('click', function () {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' })
    // the button hides at the top; keep keyboard focus at the start of the page instead of losing it
    header.querySelector('a')?.focus({ preventScroll: true })
  })

  window.addEventListener('scroll', avoidObstacles, { passive: true })
  window.addEventListener('resize', avoidObstacles, { passive: true })
  avoidObstacles()
})()
