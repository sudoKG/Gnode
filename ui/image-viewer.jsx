import { useRef, useState, useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'
import { Download, ExternalLink, Maximize, Minus, Plus, X } from 'lucide-react'
import './image-viewer.css'

function ImageMenu({ point, view, browser, download, close }) {
  const ref = useRef()
  useLayoutEffect(() => {
    const menu = ref.current
    menu.showModal()
    menu.style.left =
      Math.max(6, Math.min(point.x, innerWidth - menu.offsetWidth - 6)) + 'px'
    menu.style.top =
      Math.max(6, Math.min(point.y, innerHeight - menu.offsetHeight - 6)) + 'px'
  }, [point])
  const action = (fn) => () => {
    close()
    fn()
  }
  return (
    <dialog
      className="imageActions"
      aria-label="Image options"
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      {view && (
        <button onClick={action(view)}>
          <Maximize size={16} />
          View image
        </button>
      )}
      {browser && (
        <button onClick={action(browser)}>
          <ExternalLink size={16} />
          Open in browser
        </button>
      )}
      <button onClick={action(download)}>
        <Download size={16} />
        Download image
      </button>
    </dialog>
  )
}

function Viewer({ src, title, browser, download, menu, close }) {
  const dialog = useRef(),
    stage = useRef(),
    image = useRef()
  const points = useRef(new Map())
  const [view, setView] = useState({ z: 1, x: 0, y: 0 })
  const [error, setError] = useState('')
  const { z, x, y } = view
  function fit() {
    const el = stage.current,
      img = image.current
    if (!img.naturalWidth) return
    setView({
      z: Math.min(
        1,
        el.clientWidth / img.naturalWidth,
        el.clientHeight / img.naturalHeight,
      ),
      x: 0,
      y: 0,
    })
  }
  function move(scale, dx = 0, dy = 0, anchor) {
    const el = stage.current,
      img = image.current
    if (!img.naturalWidth) return
    const rect = el.getBoundingClientRect()
    const ax = anchor ? anchor.x - rect.left - rect.width / 2 : 0
    const ay = anchor ? anchor.y - rect.top - rect.height / 2 : 0
    setView((old) => {
      const next = Math.min(
        12,
        Math.max(
          Math.min(
            0.1,
            rect.width / img.naturalWidth,
            rect.height / img.naturalHeight,
          ),
          scale(old.z),
        ),
      )
      const axis = (offset, center, delta, size, length) => {
        const bound = Math.max(0, (size * next - length) / 2)
        const position = ((offset - center) * next) / old.z + center + delta
        return Math.min(bound, Math.max(-bound, position))
      }
      return {
        z: next,
        x: axis(old.x, ax, dx, img.naturalWidth, rect.width),
        y: axis(old.y, ay, dy, img.naturalHeight, rect.height),
      }
    })
  }
  const actual = () => setView({ z: 1, x: 0, y: 0 })
  const zoom = (by, point) => move((v) => v * by, 0, 0, point)
  useLayoutEffect(() => {
    const el = dialog.current
    el.showModal()
    const observer = new ResizeObserver(fit)
    observer.observe(stage.current)
    return () => observer.disconnect()
  }, [])
  const point = (e) => ({ x: e.clientX, y: e.clientY })
  function drag(e) {
    const touches = points.current,
      before = touches.get(e.pointerId)
    if (!before) return
    const after = point(e)
    touches.set(e.pointerId, after)
    const other = [...touches.values()].find((p) => p !== after)
    const dx = after.x - before.x,
      dy = after.y - before.y
    if (!other) return move((v) => v, dx, dy)
    const distance = (p) => Math.hypot(other.x - p.x, other.y - p.y)
    const ratio = distance(after) / Math.max(1, distance(before))
    move((v) => v * ratio, dx / 2, dy / 2, {
      x: (before.x + other.x) / 2,
      y: (before.y + other.y) / 2,
    })
  }
  const control = (label, Icon, fn) => (
    <button aria-label={label} title={label} onClick={fn}>
      <Icon size={20} />
    </button>
  )
  return (
    <dialog
      ref={dialog}
      className="imageViewer"
      aria-label="Image viewer"
      onClose={close}
      onKeyDown={(e) => {
        if (e.key === '+' || e.key === '=') zoom(1.4)
        if (e.key === '-') zoom(1 / 1.4)
        if (e.key === '0') fit()
        if (e.key === '1') actual()
      }}
    >
      <div
        ref={stage}
        className="imageStage"
        onContextMenu={menu}
        onWheel={(e) => zoom(e.deltaY < 0 ? 1.18 : 1 / 1.18, point(e))}
        onDoubleClick={(e) => {
          if (z < 0.99) zoom(1 / z, point(e))
          else if (z < 1.01) zoom(2, point(e))
          else fit()
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return
          e.currentTarget.setPointerCapture(e.pointerId)
          points.current.set(e.pointerId, point(e))
        }}
        onPointerMove={drag}
        onLostPointerCapture={(e) => points.current.delete(e.pointerId)}
      >
        <img
          src={src}
          alt={title}
          ref={image}
          draggable={false}
          onLoad={fit}
          onError={() => setError('Could not display this image.')}
          style={{
            transform: 'translate(' + x + 'px,' + y + 'px) scale(' + z + ')',
          }}
        />
      </div>
      {error && <div role="alert">{error}</div>}
      <div className="imageToolbar">
        {control('Zoom out', Minus, () => zoom(1 / 1.4))}
        <button
          title="Actual size (1)"
          aria-label="Actual size"
          onClick={actual}
        >
          {Math.round(z * 100)}%
        </button>
        {control('Zoom in', Plus, () => zoom(1.4))}
        {control('Fit image', Maximize, fit)}
        {browser &&
          control('Open in browser', ExternalLink, async () => {
            try {
              await browser()
            } catch {
              setError('Could not open the image in your browser.')
            }
          })}
        {download && control('Download image', Download, download)}
        {control('Close', X, close)}
      </div>
    </dialog>
  )
}

export function ImageAttachment({ src, title, browser, download, notify }) {
  const [full, show] = useState(false)
  const [point, menu] = useState(null)
  const options = download
    ? (e) => {
        e.preventDefault()
        e.stopPropagation()
        menu({ x: e.clientX, y: e.clientY })
      }
    : undefined
  return (
    <>
      <button
        className="imageThumb"
        onClick={() => show(true)}
        onContextMenu={options}
      >
        <img src={src} alt={title} />
      </button>
      {full &&
        createPortal(
          <Viewer
            {...{ src, title, browser, download }}
            menu={options}
            close={() => show(false)}
          />,
          document.body,
        )}
      {point &&
        createPortal(
          <ImageMenu
            point={point}
            close={() => menu(null)}
            view={!full ? () => show(true) : undefined}
            browser={
              browser &&
              (async () => {
                try {
                  await browser()
                } catch {
                  notify('Could not open the image in your browser.')
                }
              })
            }
            download={download}
          />,
          document.body,
        )}
    </>
  )
}
