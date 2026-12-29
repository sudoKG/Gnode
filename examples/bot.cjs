const { Bot } = require('../core/bot.cjs')
const bot = new Bot({
  seed: process.env.BOT_SEED,
  invite: process.env.GNODE_INVITE,
  name: 'Ping bot',
  internet: process.env.GNODE_INTERNET === '1',
})
bot
  .command('ping', ({ reply }) => reply('Pong!'))
  .command(
    'echo',
    ({ reply, args }) => reply(args.join(' ') || 'Usage /echo text'),
    { staff: true },
  )
  .on('warning', console.error)
bot.start()
process.once('SIGINT', () => bot.stop())
process.once('SIGTERM', () => bot.stop())
