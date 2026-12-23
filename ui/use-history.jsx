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
  anchor,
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
        expected = el.scrollTop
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
      }
      const observer = new ResizeObserver(restore)
      el.addEventListener('scroll', scroll, { passive: true })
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
          window.removeEventListener('pagehide', save)
        },
      }
    }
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
