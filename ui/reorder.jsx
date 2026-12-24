import { useRef, useEffect } from 'react'
import './reorder.css'

export function channelGroups(channels) {
  const groups = new Map()
  for (const channel of channels) {
    const group =
      channel.category ||
      (channel.type === 'voice' ? 'Voice channels' : 'Text channels')
    if (!groups.has(group)) groups.set(group, [])
    groups.get(group).push(channel)
  }
  return [...groups]
}

// Mouse drag, touch-and-hold on a Network, or drag the channel grip.
// Use only in-app IDs. Files, links and drags from other windows are ignored.
export function useReorder(kind, items, move, scope, hold) {
  const current = useRef(),
    muted = useRef(0)
  useEffect(() => () => current.current?.cancel(), [scope])
  function start(event, id) {
    if (current.current || event.button !== 0 || !event.isPrimary) return
    const el = event.currentTarget,
      touch = event.pointerType === 'touch'
    if (touch && kind === 'channel' && !event.target.closest('.channelGrip'))
      return
    const { clientX: x, clientY: y, pointerId } = event
    const scroller = el.closest('.sideBody,.drawerBody,.mobileRail,nav')
    let active = false,
      target,
      after,
      timer,
      scroll,
      lastX = x,
      lastY = y
    function activate() {
      if (!el.isConnected) return cancel()
      active = true
      el.setPointerCapture(pointerId)
      el.dataset.moving = 'true'
    }
    function mark(px, py) {
      lastX = px
      lastY = py
      deleteMark()
      const hit = document
        .elementFromPoint(px, py)
        ?.closest('[data-sort="' + kind + '"]')
      if (!hit || hit === el || !scroller?.contains(hit)) return
      target = hit
      const rect = hit.getBoundingClientRect()
      after = py >= rect.top + rect.height / 2
      hit.dataset.place = after ? 'below' : 'above'
    }
    function deleteMark() {
      if (target) delete target.dataset.place
      target = null
    }
    function drag(e) {
      if (e.pointerId !== pointerId) return
      if (!active) {
        if (Math.hypot(e.clientX - x, e.clientY - y) < 6) return
        if (touch && kind === 'network') return cancel()
        activate()
      }
      mark(e.clientX, e.clientY)
      if (!scroll && scroller)
        scroll = setInterval(() => {
          const r = scroller.getBoundingClientRect()
          const dy = lastY < r.top + 28 ? -9 : lastY > r.bottom - 28 ? 9 : 0
          if (dy) {
            scroller.scrollTop += dy
            mark(lastX, lastY)
          }
        }, 35)
    }
    function stopScroll(e) {
      if (active && e.cancelable) e.preventDefault()
    }
    function finish(e) {
      if (e.pointerId !== pointerId) return
      const stationary =
        touch && active && hold && Math.hypot(lastX - x, lastY - y) < 10
      if (active && !stationary) mark(e.clientX, e.clientY)
      const to = target?.dataset.item
      cancel()
      if (to) move({ id, target: to, after })
      else if (stationary) hold(id, x, y)
    }
    function abort(e) {
      if (e.key === 'Escape') cancel()
    }
    function cancel() {
      if (active) muted.current = Date.now() + 350
      clearTimeout(timer)
      clearInterval(scroll)
      delete el.dataset.moving
      if (el.hasPointerCapture(pointerId)) el.releasePointerCapture(pointerId)
      deleteMark()
      current.current = null
      window.removeEventListener('pointermove', drag)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', abort)
      window.removeEventListener('blur', cancel)
      el.removeEventListener('touchmove', stopScroll)
    }
    current.current = { cancel }
    if (touch && kind === 'network') timer = setTimeout(activate, 340)
    el.addEventListener('touchmove', stopScroll, { passive: false })
    window.addEventListener('pointermove', drag)
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', abort)
    window.addEventListener('blur', cancel)
  }
  return (id) =>
    !move || (items.length < 2 && !hold)
      ? {}
      : {
          'data-sort': kind,
          'data-item': id,
          onPointerDown: (e) => start(e, id),
          onDragStart: (e) => e.preventDefault(),
          onClickCapture: (e) => {
            if (Date.now() < muted.current) {
              e.stopPropagation()
              e.preventDefault()
              muted.current = 0
            }
          },
          onKeyDown: (e) => {
            if (!e.altKey || !['ArrowUp', 'ArrowDown'].includes(e.key)) return
            e.preventDefault()
            const after = e.key === 'ArrowDown'
            const target = items[items.indexOf(id) + (after ? 1 : -1)]
            if (target) move({ id, target, after })
          },
        }
}
