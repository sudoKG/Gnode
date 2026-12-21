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
