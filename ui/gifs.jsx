import { useEffect, useRef, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  Search,
  X,
  ImageOff,
} from 'lucide-react'
import './gifs.css'
import { ImageAttachment } from './image-viewer'

export function GifButton({ open, disabled }) {
  return (
    <button
      type="button"
      className="gifButton"
      aria-label="Search GIFs"
      title="Search GIFs"
      disabled={disabled}
      onClick={open}
    >
      <span>GIF</span>
    </button>
  )
}

// Fetch media only near the viewport, and release off-screen chat images on mobile.
export function GifImage({ request, id, network, room, title }) {
  const box = useRef()
  const [src, set] = useState()
  useEffect(() => {
    let generation = 0
    const observer = new IntersectionObserver(
      ([entry]) => {
        const current = ++generation
        if (!entry.isIntersecting) return set(undefined)
        const load = network
          ? request('readImage', { key: network, uid: id, room })
          : request('gif', { action: 'preview', uid: id })
        load
          .catch(() => null)
          .then((url) => {
            if (current === generation) set(url || null)
          })
      },
      { rootMargin: network ? '300px' : '40px' },
    )
    observer.observe(box.current)
    return () => {
      generation++
      observer.disconnect()
    }
  }, [request, id, network, room])
  return (
    <span className={network ? 'gifMessage' : 'gifPreview'} ref={box}>
      {src ? (
        network ? (
          <ImageAttachment
            src={src}
            title={title}
            browser={async () => {
              const link = await request('readImage', {
                key: network,
                uid: id,
                room,
                action: 'browser',
              })
              if (!link) throw Error('Image unavailable')
              window.Phone.openImage(link)
            }}
          />
        ) : (
          <img src={src} alt={title} onError={() => set(null)} />
        )
      ) : src === null ? (
        <>
          <ImageOff size={16} />
          {network ? 'Image unavailable' : title}
        </>
      ) : (
        <LoaderCircle className="gifSpin" size={18} />
      )}
    </span>
  )
}

export function GifPicker({ request, choose }) {
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [results, setResults] = useState()
  const [error, setError] = useState('')
  const [selecting, select] = useState('')
  const [retry, retrySearch] = useState(0)
  const alive = useRef(false)
  const grid = useRef()
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  useEffect(() => {
    let active = true
    setResults(null)
    setError('')
    const timer = setTimeout(
      async () => {
        try {
          const data = await request('gif', {
            action: 'search',
            text: query.trim(),
            index: page,
          })
          if (active) {
            setResults(data)
            grid.current.scrollTop = 0
          }
        } catch {
          if (active) setError('Could not load GIFs. Check your connection.')
        }
      },
      query.trim() ? 420 : 0,
    )
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [query, page, retry, request])
  const search = (value) => {
    setQuery(value)
    setPage(1)
  }
  const pick = async (id) => {
    select(id)
    setError('')
    try {
      const file = await request('gif', { action: 'select', uid: id })
      if (alive.current) choose(file)
    } catch (e) {
      if (alive.current) {
        select('')
        setError(e.message || 'Could not load this GIF.')
      }
    }
  }
  return (
    <div className="gifPicker">
      <div className="gifSearch">
        <Search size={18} />
        <input
          autoFocus={!!window.gnode}
          aria-label="Search GifSnap"
          placeholder="Search GIFs"
          type="text"
          maxLength={100}
          value={query}
          disabled={!!selecting}
          onChange={(e) => search(e.target.value)}
        />
        {query && (
          <button
            type="button"
            aria-label="Clear GIF search"
            disabled={!!selecting}
            onClick={() => search('')}
          >
            <X size={16} />
          </button>
        )}
      </div>
      <div className="gifChips">
        {[
          'Trending',
          'LOL',
          'Happy',
          'Wow',
          'Love',
          'Cats',
          'Dance',
          'Cheers',
        ].map((label, i) => (
          <button
            type="button"
            key={label}
            disabled={!!selecting}
            aria-pressed={query === (i ? label : '')}
            onClick={() => search(i ? label : '')}
          >
            {label}
          </button>
        ))}
      </div>
      {error && (
        <div role="alert" className="gifError">
          {error}
          {!results && (
            <button type="button" onClick={() => retrySearch(retry + 1)}>
              Retry
            </button>
          )}
        </div>
      )}
      <div ref={grid} className="gifGrid" aria-busy={!results && !error}>
        {!results && !error && (
          <div className="gifEmpty" role="status">
            <LoaderCircle className="gifSpin" size={20} /> Finding GIFs…
          </div>
        )}
        {results?.items.length === 0 && (
          <div className="gifEmpty">No GIFs found. Try another search.</div>
        )}
        {results?.items.map(({ id, title }) => (
          <button
            type="button"
            key={id}
            disabled={!!selecting}
            aria-label={'Attach ' + title}
            title={title}
            onClick={() => pick(id)}
          >
            <GifImage request={request} id={id} title={title} />
            {selecting === id && (
              <span className="gifLoading">
                <LoaderCircle className="gifSpin" size={22} />
              </span>
            )}
          </button>
        ))}
      </div>
      <div className="gifFooter">
        <span>{selecting ? 'Preparing GIF…' : 'Searches go to GifSnap'}</span>
        <button
          type="button"
          aria-label="Previous GIFs"
          disabled={!!selecting || page === 1}
          onClick={() => setPage(page - 1)}
        >
          <ChevronLeft size={18} />
        </button>
        {page}
        <button
          type="button"
          aria-label="More GIFs"
          disabled={!!selecting || !results?.more}
          onClick={() => setPage(page + 1)}
        >
          <ChevronRight size={18} />
        </button>
      </div>
    </div>
  )
}
