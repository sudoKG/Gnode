import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import './tool-window.css'

export function ToolWindow({
  title,
  icon: Icon,
  children,
  close,
  kind,
  mini = false,
  actions,
}) {
  const win = useRef()
  useEffect(() => {
    if (mini) return
    const previous = document.activeElement
    const box = win.current
    box.focus()
    return () => {
      if (previous?.isConnected) previous.focus({ preventScroll: true })
    }
  }, [mini])
  return createPortal(
    <div
      className={'ctShade gnShade ' + (mini ? 'gnMini' : '')}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => {
        e.stopPropagation()
        if (e.target === e.currentTarget && !mini) close()
      }}
      onContextMenu={(e) => e.stopPropagation()}
    >
      <section
        ref={win}
        tabIndex={-1}
        aria-label={mini ? 'Watch together player' : title}
        role={mini ? 'region' : 'dialog'}
        aria-modal={mini ? undefined : true}
        className={'ctSheet gnWindow ' + kind}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !mini) {
            e.stopPropagation()
            close()
          }
          if (e.key === 'Tab' && !mini) {
            const controls = [
              ...win.current.querySelectorAll(
                'button:not(:disabled),input:not(:disabled),select:not(:disabled),[tabindex="0"]',
              ),
            ].filter((x) => x.getClientRects().length)
            const first = controls[0],
              last = controls.at(-1)
            if (
              (e.shiftKey &&
                (document.activeElement === first ||
                  document.activeElement === win.current)) ||
              (!e.shiftKey && document.activeElement === last)
            ) {
              e.preventDefault()
              ;(e.shiftKey ? last : first)?.focus()
            }
          }
        }}
      >
        {!mini && (
          <div className="gnWindowTop">
            <Icon />
            <h3>{title}</h3>
            {actions}
            <button className="gnBare" aria-label="Close" onClick={close}>
              <X />
            </button>
          </div>
        )}
        {children}
      </section>
    </div>,
    document.body,
  )
}
export function Toggle({ children, ...props }) {
  return (
    <label className="gnSwitch">
      <span>{children}</span>
      <input type="checkbox" {...props} />
    </label>
  )
}
