import { NetworkIcon } from './photo'
import './channel-welcome.css'

// Part of the signed channel description, so new members can read the
// introduction without acquiring keys to earlier chat messages.
export function ChannelWelcome({ channel, photo, name }) {
  const [heading, ...body] = channel.welcome.split(/\n\s*\n/)
  return (
    <div className="channelWelcome">
      <div className="welcomeSource">
        <NetworkIcon photo={photo} name={name} size={34} />
        <strong>{name}</strong>
        <span>Welcome</span>
      </div>
      {channel.topic && <small>{channel.topic}</small>}
      {heading.length <= 80 ? <h2>{heading}</h2> : <p>{heading}</p>}
      {body.map((paragraph, index) => (
        <p key={index}>{paragraph}</p>
      ))}
    </div>
  )
}
