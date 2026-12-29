import { Mention } from './mentions'
import Markdown from 'react-markdown'
import gfm from 'remark-gfm'
import { safe, api } from './shared'
// Resolve only the inline nodes we inserted at known offsets. A member's
// display name never becomes Markdown syntax or a link destination.
export function Rich({ message, mobile = false, ...profile }) {
  const { text, mentions } = message
  let offset = 0
  function render(part, i) {
    const start = offset
    offset += part.length
    if (i % 2)
      return (
        <button
          key={i}
          className="spoiler"
          onClick={(e) => e.currentTarget.classList.toggle('revealed')}
        >
          {part.slice(2, -2)}
        </button>
      )
    let source = '',
      cursor = start
    const tagged = new Map()
    for (const tag of mentions || []) {
      if (tag.start < start || tag.end > offset) continue
      // Editing can put backticks around a tag that was already chosen.
      if ((text.slice(0, tag.start).match(/\x60/g)?.length || 0) % 2) continue
      source += text.slice(cursor, tag.start)
      tagged.set(source.length, tag)
      source += '![mention]()'
      cursor = tag.end
    }
    source += text.slice(cursor, offset)
    return (
      <Markdown
        key={i}
        skipHtml
        remarkPlugins={[gfm]}
        components={{
          img: ({ alt, node }) => {
            const tag = tagged.get(node.position?.start.offset)
            return tag ? (
              <Mention tag={tag} text={text} {...profile} />
            ) : (
              <span>{alt}</span>
            )
          },
          a: ({ href, children, node }) =>
            mobile ||
            node.children.some(
              (child) =>
                child.tagName === 'img' &&
                tagged.has(child.position?.start.offset),
            ) ? (
              <span>{children}</span>
            ) : (
              <button
                className="link"
                title={href}
                onClick={safe(() => api('open', { url: href }))}
              >
                {children}
              </button>
            ),
        }}
      >
        {source}
      </Markdown>
    )
  }
  return <div className="md">{text.split(/(\|\|[^|]+\|\|)/g).map(render)}</div>
}
