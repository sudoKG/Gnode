import { useLayoutEffect, useRef } from 'react'

// Anchor the visible message, not a percentage of a growing chat log.
export function useHistory({
  request,
  me,
  network,
  room,
  view = '',
  items,
  ready = true,
  readEdge,
  anchor,
  loadOlder,
}) {
  const box = useRef(),
    tracker = useRef()
  const scope = JSON.stringify([
    me,
    room?.startsWith('dm:') ? '' : network,
    room,
    view,
  ])
  useLayoutEffect(() => {
    const el = box.current
    if (
      tracker.current?.el !== el ||
      tracker.current?.scope !== scope ||
      !ready
    ) {
      tracker.current?.dispose()
      tracker.current = null
    }
    if (!el || !ready) return
    if (!tracker.current) {
      let sent = ''
      function acknowledge() {
        if (
          view ||
          !room ||
          !me ||
          document.hidden ||
          !document.hasFocus() ||
          !el.clientHeight ||
          el.scrollHeight - el.clientHeight - el.scrollTop > 4
        )
          return
        const last = tracker.current?.readEdge || {}
        const serialized = JSON.stringify(last)
        if (!Object.keys(last).length || sent === serialized) return
        sent = serialized
        request('markRead', {
          account: me,
          key: tracker.current.network,
          room,
          last,
        }).catch(() => {
          sent = ''
        })
      }
      document.addEventListener('visibilitychange', acknowledge)
      window.addEventListener('focus', acknowledge)
      let touchY
      function earlier() {
        const t = tracker.current
        if (
          !t?.loadOlder ||
          (t.requested === t.items?.[0]?.id && t.requested !== undefined)
        )
          return
        t.requested = t.items?.[0]?.id
        t.loadOlder()
      }
      // A short page may not overflow yet. A wheel-up or downward swipe
      // at its top still means the reader wants the preceding page.
      const wheel = (e) => {
        if (el.scrollTop <= 0 && e.deltaY < 0) earlier()
      }
      const start = (e) => {
        touchY = el.scrollTop <= 0 ? e.touches[0]?.clientY : undefined
      }
      const move = (e) => {
        if (touchY !== undefined && e.touches[0]?.clientY - touchY > 45) {
          touchY = undefined
          earlier()
        }
      }
      let point = anchor,
        expected,
        dirty = false,
        timer
      const save = () => {
        clearTimeout(timer)
        if (dirty && !view)
          request('reading', {
            key: network,
            room,
            account: me,
            value: point,
          }).catch(() => {})
        dirty = false
      }
      function remember(next) {
        point = next
        dirty = true
        clearTimeout(timer)
        timer = setTimeout(save, 250)
      }
      function scroll() {
        if (el.scrollTop === expected || !el.clientHeight) return
        acknowledge()
        const up = el.scrollTop < expected
        expected = el.scrollTop
        if (up && el.scrollTop < 100) earlier()
        if (el.scrollHeight - el.clientHeight - el.scrollTop <= 3)
          return remember(null)
        const top = el.getBoundingClientRect().top
        const visible = Array.from(
          el.querySelectorAll('[data-message-id]'),
        ).find((x) => x.getBoundingClientRect().bottom > top)
        if (visible)
          remember({
            id: visible.dataset.messageId,
            y: visible.getBoundingClientRect().top - top,
          })
      }
      function restore() {
        if (!el.clientHeight || el.querySelector('.inlineEdit')) return
        const item =
          point &&
          Array.from(el.querySelectorAll('[data-message-id]')).find(
            (x) => x.dataset.messageId === point.id,
          )
        if (item)
          el.scrollTop +=
            item.getBoundingClientRect().top -
            el.getBoundingClientRect().top -
            point.y
        else el.scrollTop = el.scrollHeight
        expected = el.scrollTop
        acknowledge()
      }
      const observer = new ResizeObserver(restore)
      el.addEventListener('scroll', scroll, { passive: true })
      el.addEventListener('wheel', wheel, { passive: true })
      el.addEventListener('touchstart', start, { passive: true })
      el.addEventListener('touchmove', move, { passive: true })
      window.addEventListener('pagehide', save)
      tracker.current = {
        el,
        scope,
        refresh() {
          observer.disconnect()
          observer.observe(el)
          for (const child of el.children) observer.observe(child)
          restore()
        },
        bottom() {
          remember(null)
          restore()
        },
        dispose() {
          save()
          observer.disconnect()
          el.removeEventListener('scroll', scroll)
          el.removeEventListener('wheel', wheel)
          el.removeEventListener('touchstart', start)
          el.removeEventListener('touchmove', move)
          window.removeEventListener('pagehide', save)
          document.removeEventListener('visibilitychange', acknowledge)
          window.removeEventListener('focus', acknowledge)
        },
      }
    }
    tracker.current.network = network
    tracker.current.readEdge = readEdge
    tracker.current.loadOlder = loadOlder
    if (!loadOlder) tracker.current.requested = undefined
    if (tracker.current.items !== items) {
      tracker.current.items = items
      tracker.current.refresh()
    }
  })
  useLayoutEffect(
    () => () => {
      tracker.current?.dispose()
      tracker.current = null
    },
    [],
  )
  return [box, () => tracker.current?.bottom()]
}
