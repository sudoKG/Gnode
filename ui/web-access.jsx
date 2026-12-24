import { useEffect, useRef } from 'react'
import { code, connection, parseCode, wire } from './pairing'

export function useWebAccess(state, api, on) {
  const keys = state?.networks
    ? state.networks
        .filter((n) => n.listenWeb)
        .map((n) => n.key)
        .sort()
        .join(',')
    : ''
  // One Network changing hosts must not tear down the others' data channels.
  const active = useRef(keys)
  useEffect(() => {
    active.current = keys
  }, [keys])
  const listening = !!keys
  useEffect(() => {
    if (!listening) return
    let cancelled = false,
      timer
    const links = new Map()
    const run = (data) => api('browserMember', data)
    const close = (sid) => {
      const link = links.get(sid)
      if (!link) return
      links.delete(sid)
      link.end()
      run({ action: 'close', sid }).catch(() => {})
    }
    const offs = [
      on('memberClosed', close),
      on('memberData', ({ sid, data }) => links.get(sid)?.send?.(data)),
    ]
    async function accept({ sid, offer }) {
      if (cancelled) return
      try {
        const link = connection(!window.gnode?.offlineTest, () => close(sid))
        links.set(sid, link)
        const pc = link.pc
        pc.ondatachannel = ({ channel }) => {
          if (channel.label !== 'gnode-member' || link.send) return close(sid)
          link.send = wire(
            channel,
            (value) => {
              if (typeof value !== 'string' || value.length > 9 * 1024 * 1024)
                return close(sid)
              run({ action: 'data', sid, value }).catch(() => close(sid))
            },
            () => close(sid),
          )
          run({ action: 'ready', sid }).catch(() => close(sid))
        }
        await pc.setRemoteDescription(parseCode(offer, 'offer'))
        const value = await code(pc, true)
        if (!cancelled) await run({ action: 'answer', sid, value })
      } catch {
        close(sid)
      }
    }
    async function poll() {
      await Promise.allSettled(
        active.current
          .split(',')
          .filter(Boolean)
          .map(async (key) => {
            const offers = await run({ action: 'poll', key })
            if (!cancelled) offers.forEach(accept)
          }),
      )
      if (!cancelled) timer = setTimeout(poll, 6000)
    }
    poll()
    return () => {
      cancelled = true
      clearTimeout(timer)
      offs.forEach((f) => f())
      for (const sid of links.keys()) close(sid)
    }
  }, [listening, state?.me])
}
