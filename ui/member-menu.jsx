import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  UserRound,
  MessageCircle,
  UserPlus,
  UserCheck,
  UserMinus,
  Timer,
  LogOut,
  Ban,
  X,
} from 'lucide-react'
import './member-menu.css'

export function useMemberMenu(scope) {
  const [at, set] = useState(null)
  const hold = useRef(),
    opened = useRef(false)
  function cancel() {
    clearTimeout(hold.current?.timer)
    hold.current = null
  }
  useEffect(() => {
    set(null)
    return cancel
  }, [scope])
  function trigger(id, profile) {
    function show(target, x, y) {
      cancel()
      opened.current = true
      const rect = target.getBoundingClientRect()
      set({ id, x: x || rect.left + 16, y: y || rect.bottom, scope })
    }
    return {
      'aria-haspopup': 'menu',
      onClick: (e) => {
        if (e.detail && opened.current) return
        profile()
      },
      onContextMenu: (e) => {
        e.preventDefault()
        e.stopPropagation()
        show(e.currentTarget, e.clientX, e.clientY)
      },
      onPointerDown: (e) => {
        e.stopPropagation()
        cancel()
        opened.current = false
        if (e.pointerType !== 'touch' || !e.isPrimary) return
        const { clientX: x, clientY: y, currentTarget: target } = e
        hold.current = {
          x,
          y,
          timer: setTimeout(() => {
            if (!target.isConnected) return
            show(target, x, y)
          }, 500),
        }
      },
      onPointerMove: (e) => {
        const h = hold.current
        if (h && Math.hypot(h.x - e.clientX, h.y - e.clientY) > 9) cancel()
      },
      onPointerUp: cancel,
      onPointerCancel: cancel,
      onPointerLeave: cancel,
    }
  }
  return {
    at: at?.scope === scope ? at : null,
    trigger,
    close: () => set(null),
  }
}

export function MemberMenu({
  menu,
  me,
  person,
  owner,
  admin,
  connected,
  directFriends,
  standby,
  social,
  profile,
  message,
  request,
  notify,
}) {
  const node = useRef(null)
  // WebView can synthesize a click on whichever action is now under
  // the finger that opened the menu. Require a fresh press inside it.
  const pressed = useRef(false)
  const [confirm, setConfirm] = useState(null)
  const [busy, setBusy] = useState(false)
  const { at, close } = menu
  const { id, x, y } = at
  const self = me === id
  const canModerate =
    !self &&
    connected &&
    !standby &&
    admin &&
    id !== owner &&
    (me === owner || person.role !== 'admin')
  const friend = social?.find((f) => f.from === id || f.to === id)
  const timeout = person.until > Date.now()
  const prompt =
    confirm && (confirm.op === 'friend' ? friend?.accepted : canModerate)
      ? confirm
      : null
  useLayoutEffect(() => {
    const el = node.current
    el.showModal()
    const reposition = () => {
      el.style.left =
        Math.max(8, Math.min(x, innerWidth - el.offsetWidth - 8)) + 'px'
      el.style.top =
        Math.max(8, Math.min(y, innerHeight - el.offsetHeight - 8)) + 'px'
    }
    reposition()
    const observer = new ResizeObserver(reposition)
    observer.observe(el)
    window.addEventListener('resize', reposition)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', reposition)
      el.close()
    }
  }, [x, y])
  useLayoutEffect(() => {
    node.current.querySelector('button')?.focus({ preventScroll: true })
  }, [prompt])
  async function run(op, args, success) {
    if (busy) return
    setBusy(true)
    try {
      await request(op, { user: id, ...args })
      notify(success)
    } catch (err) {
      notify(err.message)
    } finally {
      close()
    }
  }
  function item(label, Icon, action, danger = false) {
    return (
      <button
        type="button"
        role="menuitem"
        disabled={busy}
        className={danger ? 'memberDanger' : ''}
        onClick={action}
      >
        <Icon size={17} aria-hidden="true" />
        {label}
      </button>
    )
  }
  function navigate(e) {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
    e.preventDefault()
    const list = [...node.current.querySelectorAll('button')]
    const index = list.indexOf(document.activeElement)
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? list.length - 1
          : (index + (e.key === 'ArrowDown' ? 1 : -1) + list.length) %
            list.length
    list[next].focus()
  }
  return (
    <dialog
      className="memberActions"
      ref={node}
      aria-label={'Actions for ' + person.name}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onPointerDownCapture={() => {
        pressed.current = true
      }}
      onClickCapture={(e) => {
        if (e.detail && !pressed.current) {
          e.preventDefault()
          e.stopPropagation()
        }
      }}
      onClick={(e) => {
        if (e.target === node.current) close()
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        if (pressed.current) close()
      }}
      onKeyDown={navigate}
    >
      <div role="menu" aria-label={person.name}>
        <strong>{person.name}</strong>
        {prompt ? (
          <>
            <p>{prompt.label}?</p>
            {item('Cancel', X, () => setConfirm(null))}
            {item(
              'Confirm',
              prompt.icon,
              () => run(prompt.op, prompt.args, prompt.success),
              true,
            )}
          </>
        ) : (
          <>
            {item('View profile', UserRound, () => {
              close()
              profile(id)
            })}
            {!self &&
              item('Message', MessageCircle, () => {
                close()
                message('dm:' + [me, id].sort().join(','))
              })}
            {!self &&
              connected &&
              !standby &&
              (!friend ? (
                item('Send friend request', UserPlus, () =>
                  run('friend', { action: 'add' }, 'Friend request sent'),
                )
              ) : friend.accepted ? (
                item('Remove friend', UserMinus, () =>
                  setConfirm({
                    op: 'friend',
                    icon: UserMinus,
                    args: { action: 'remove' },
                    label: 'Remove ' + person.name + ' from friends',
                    success: 'Friend removed',
                  }),
                )
              ) : friend.from === me ? (
                item('Cancel friend request', UserMinus, () =>
                  run(
                    'friend',
                    { action: 'remove' },
                    'Friend request canceled',
                  ),
                )
              ) : (
                <>
                  {item('Accept friend request', UserCheck, () =>
                    run(
                      'friend',
                      { action: 'accept' },
                      'Friend request accepted',
                    ),
                  )}
                  {item('Decline request', UserMinus, () =>
                    run('friend', { action: 'remove' }, 'Request declined'),
                  )}
                </>
              ))}
            {!self &&
              connected &&
              !standby &&
              directFriends &&
              (!friend ||
                (!friend.accepted &&
                  friend.to === me &&
                  (friend.offer || friend.offerBy))) && (
                <p>
                  Direct DMs can share your IP address with accepted friends.
                </p>
              )}
            {canModerate && (
              <>
                <hr />
                {item(timeout ? 'Clear timeout' : 'Timeout 10 min', Timer, () =>
                  run(
                    'timeout',
                    { clear: timeout },
                    timeout ? 'Timeout cleared' : 'Member timed out',
                  ),
                )}
                {item(
                  'Kick',
                  LogOut,
                  () =>
                    setConfirm({
                      op: 'kick',
                      icon: LogOut,
                      label: 'Kick ' + person.name + ' from this Network',
                      success: 'Member kicked',
                    }),
                  true,
                )}
                {item(
                  'Ban',
                  Ban,
                  () =>
                    setConfirm({
                      op: 'ban',
                      icon: Ban,
                      label: 'Ban ' + person.name + ' from this Network',
                      success: 'Member banned',
                    }),
                  true,
                )}
              </>
            )}
          </>
        )}
      </div>
    </dialog>
  )
}
