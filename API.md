# Node client API

CommonJS modules under core/ run on Node 22.17+ with node:sqlite and the locked native dependencies. This API is experimental and versioned with the desktop application.

- `new Store(path, key)` opens a SQLite vault with a 32-byte Buffer key. Use a separate vault per identity. Use `:memory:` for an ephemeral bot.
- `newSeed()` returns a random base64url identity secret. `id(seed)` yields the public identifier. Never publish the seed.
- `parse(link)` validates an invitation. Pass only trusted links.
- `new Client(store, seed, profile, route, prefs).start()` connects. Profile requires name. Standard routes are direct by default. Set internet only with explicit consent.
- Subscribe with `on('change', listener)`, `on('message', message => ...)` and `on('warning', text => ...)`. History replay can also emit messages. Check status equals Connected before responding. A message includes id, room, author, text, time and optional file, reply or poll. The meta property includes channels and members.
- `post(room, {text, reply})` queues and returns the message ID. `request('invite', {days:1,uses:1})` requires an administrator. `await client.stop()` disconnects.
- Owners can replace a member's assignments with `request('role', {user, roles: [writerId, speakerId]})`. Use IDs from `meta.roles`. The first custom role sets the name color. Add `'admin'` for administrator access, or use `['member']` or `['reader']` alone. Pass `previousRoles` to reject stale changes. Read assignments with `roleIds(meta.members[user])` from `core/roles.cjs`. The legacy `role` field holds the first role (administrator first) and `extraRoles` holds any others.
- Bots are ordinary key identities. Create an invitation for the bot and use Network settings to restrict its role. It can decrypt messages sent to it. Avoid adding bots to confidential rooms. There is no special API token service, command registry or incoming webhook endpoint.

**Example** — provide BOT_SEED and GNODE_INVITE to `node examples/bot.cjs` and type /ping after it connects. The test suite launches this exact process against a live Network. It sends Pong! as a reply. Its local store is ephemeral. Its identity persists only if the operator retains the seed.

## Bot SDK

Run [the example](examples/bot.cjs) as its own Node process. Give the bot a dedicated identity, an invite and the minimum channel access it needs. The bot runs on your machine. Its operator can read everything addressed to that account.

```js
const { Bot } = require('./core/bot.cjs')
const bot = new Bot({
  seed: process.env.BOT_SEED,
  invite: process.env.GNODE_INVITE,
  channels: [process.env.HELP_CHANNEL_ID],
  name: 'Welcome desk',
})
bot.command('help', ({ reply }) => reply('See the pinned guide.'))
bot.command('announce', ({ args, reply }) => reply(args.join(' ')), {
  staff: true, cooldown: 10000
})
bot.on('warning', console.error)
bot.start()
process.once('SIGINT', () => bot.stop())
```

- The optional `channels` list limits command handling, not decryption. Omit it to listen in all accessible channels. Internet discovery requires `internet: true`. Pass a dedicated `store` for persistence and close it yourself after `await bot.stop()`.
- Command names omit the slash. A handler gets `args` split on whitespace, channel ID `room`, account ID `author`, message ID `id` and `reply(text)`. Set `staff` for owner/admin access or `role` to require an assigned role ID. Both checks apply if both are set.
- Cooldowns are per account and command in milliseconds, defaulting to 1500. The SDK ignores DMs, its own posts and events while disconnected. For actions with lasting effects, remember processed message IDs across restarts. Treat all arguments as untrusted text.
