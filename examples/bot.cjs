const Client = require('../core/client.cjs'),
  Store = require('../core/store.cjs')
const { decode, newSeed, check } = require('../core/crypto.cjs')
const { parse } = require('../core/transport.cjs')
check(
  process.env.BOT_SEED && process.env.GNODE_INVITE,
  'Set BOT_SEED and GNODE_INVITE',
)
const bot = new Client(
  new Store(':memory:', decode(newSeed())),
  process.env.BOT_SEED,
  { name: 'Ping bot' },
  parse(process.env.GNODE_INVITE),
)
bot.on('message', (m) => {
  if (bot.status === 'Connected' && m.author !== bot.me && m.text === '/ping')
    bot.post(m.room, { reply: m.id, text: 'Pong!' })
})
bot.on('warning', console.error)
bot.start()
