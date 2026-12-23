const path = require('node:path')
const alias = {
  'node:crypto': 'compat.cjs',
  'node:timers/promises': 'compat.cjs',
  'sodium-native': 'sodium.cjs',
  './pool.cjs': 'pool.cjs',
  './hosting.cjs': 'compat.cjs',
  './transport.cjs': 'transport.cjs',
  './media.cjs': 'compat.cjs',
}
module.exports = {
  name: 'browser-member',
  setup(build) {
    build.onResolve({ filter: /.*/ }, (args) => {
      if (
        args.importer.includes('libsodium-sumo') &&
        ['node:fs', 'node:crypto'].includes(args.path)
      )
        return { path: args.path, external: true }
      if (args.resolveDir !== path.resolve('core')) return
      if (args.path === 'node:events')
        return { path: require.resolve('events/') }
      if (Object.hasOwn(alias, args.path))
        return { path: path.join(__dirname, alias[args.path]) }
    })
  },
}
