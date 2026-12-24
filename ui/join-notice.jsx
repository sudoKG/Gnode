import { useState } from 'react'
import { ArrowRight, SmilePlus, Check } from 'lucide-react'
import greetings from './greetings.cjs'
import './join-notice.css'

export function JoinNotice({ row, name, actions, canGreet, send, notify }) {
  const [mode, setMode] = useState('')
  const time = new Date(row.time)
  async function greet(label, url) {
    if (mode !== 'choose') return
    setMode('sending')
    try {
      await send({
        text: 'Welcome, ' + name + '!',
        reply: row.id,
        file: { name: label + '.gif', url },
      })
      setMode('sent')
    } catch (err) {
      setMode('choose')
      notify(err.message)
    }
  }
  return (
    <div className="joinNotice" data-message-id={row.id}>
      <span className="joinArrow">
        <ArrowRight size={17} aria-hidden="true" />
      </span>
      <div className="joinBody">
        <div className="joinLine">
          <span>
            Welcome,{' '}
            <button className="joinWho" {...actions}>
              {name}
            </button>
            !
          </span>
          <time dateTime={time.toISOString()} title={time.toLocaleString()}>
            {time.toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </time>
          {canGreet &&
            (mode === 'sent' ? (
              <span className="joinSent">
                <Check size={14} />
                Sent
              </span>
            ) : (
              <button
                className="joinGreet"
                aria-expanded={mode === 'choose'}
                disabled={mode === 'sending'}
                onClick={() => setMode(mode ? '' : 'choose')}
              >
                <SmilePlus size={15} />
                Say hi
              </button>
            ))}
        </div>
        {canGreet && mode === 'choose' && (
          <div role="group" aria-label="Welcome GIFs" className="joinChoices">
            {Object.entries(greetings).map(([label, url]) => (
              <button
                key={label}
                type="button"
                onClick={() => greet(label, url)}
                aria-label={'Send ' + label + ' welcome GIF'}
                title={'Send ' + label}
              >
                <img src={url} alt="" width="60" height="60" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
