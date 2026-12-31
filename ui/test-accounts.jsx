import React, { useState } from 'react'

// A parked test cohort never masquerades as online, contactable members.
// Keep the 1,000 rows out of the DOM until someone browses them.
export default function TestAccounts({ names, filter = '' }) {
  const [open, setOpen] = useState(false)
  const [page, setPage] = useState(0)
  if (!Array.isArray(names) || !names.length) return null
  const rows = filter
    ? names.filter((name) => name.toLowerCase().includes(filter.toLowerCase()))
    : names
  if (!rows.length) return null
  const limit = 32
  const last = Math.ceil(rows.length / limit) - 1
  const current = Math.min(page, last)
  return (
    <div style={{ padding: '8px 10px', fontSize: '0.9em' }}>
      <button
        type="button"
        className="row"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? '▾' : '▸'} Test accounts · {rows.length}
      </button>
      {open && (
        <>
          <p>
            Offline accounts for load testing. They cannot read messages or
            receive DMs.
          </p>
          {rows.slice(current * limit, current * limit + limit).map((name) => (
            <div key={name} style={{ padding: '5px 0' }}>
              {name}
            </div>
          ))}
          {last > 0 && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <button
                type="button"
                disabled={!current}
                onClick={() => setPage(current - 1)}
              >
                Previous
              </button>
              <span>
                {current + 1} / {last + 1}
              </span>
              <button
                type="button"
                disabled={current === last}
                onClick={() => setPage(current + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
