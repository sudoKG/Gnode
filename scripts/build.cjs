const fs = require('node:fs')
const sharp = require('sharp')
async function build() {
  fs.mkdirSync('dist', { recursive: true })
  const mark = fs.readFileSync('assets/mark.svg')
  fs.copyFileSync('assets/mark.svg', 'dist/mark.svg')
  fs.copyFileSync('assets/community.webp', 'dist/community.webp')
  const tile = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" rx="128" fill="#111a24"/><g transform="translate(48 48) scale(4.16)">' +
      mark.toString().replace(/<svg[^>]+>|<\/svg>/g, '') +
      '</g></svg>',
  )
  await sharp(tile).png().toFile('dist/icon.png')
  const ico = (await import('png-to-ico')).default
  fs.writeFileSync('dist/icon.ico', await ico('dist/icon.png'))
  fs.copyFileSync('ui/index.html', 'dist/index.html')
  fs.copyFileSync('ui/youtube.html', 'dist/youtube.html')
  for (const f of ['inter', 'manrope'])
    fs.copyFileSync(
      'node_modules/@fontsource-variable/' +
        f +
        '/files/' +
        f +
        '-latin-wght-normal.woff2',
      'dist/' + f + '.woff2',
    )
  await require('esbuild').build({
    ...require('./media-build.cjs'),
    entryPoints: ['ui/app.jsx'],
    loader: {
      '.wasm': 'binary',
      '.tflite': 'binary',
      '.webp': 'dataurl',
      '.wav': 'dataurl',
      '.gif': 'dataurl',
    },
    external: ['*.woff2'],
    bundle: true,
    outfile: 'dist/app.js',
    minify: true,
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
  })
  const web = 'dist/web'
  fs.mkdirSync(web, { recursive: true })
  for (const file of [
    'index.html',
    'icon.png',
    'mark.svg',
    'inter.woff2',
    'manrope.woff2',
  ])
    fs.copyFileSync('dist/' + file, web + '/' + file)
  fs.writeFileSync(
    web + '/index.html',
    fs
      .readFileSync('ui/index.html', 'utf8')
      .replace(
        '<title>Opening gnode…</title>',
        '<title>Gnode Web</title><meta name="referrer" content="no-referrer"><meta name="robots" content="noindex"><link rel="icon" href="mark.svg"><link rel="apple-touch-icon" href="icon.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Gnode"><meta name="theme-color" content="#101217"><link rel="manifest" href="manifest.webmanifest">',
      )
      .replace('frame-src gnode-player://org.gnode.desktop', "frame-src 'self'")
      .replace(
        'connect-src https:',
        "manifest-src 'self'; connect-src 'self' https:",
      ),
  )
  fs.copyFileSync('ui/youtube.html', web + '/youtube.html')
  fs.copyFileSync('web/manifest.webmanifest', web + '/manifest.webmanifest')
  fs.copyFileSync('web/connect.php', web + '/connect.php')
  await require('esbuild').build({
    entryPoints: ['ui/web.jsx'],
    ...require('./media-build.cjs'),
    plugins: [
      require('../web/plugin.cjs'),
      ...require('./media-build.cjs').plugins,
    ],
    inject: ['web/globals.js'],
    loader: {
      '.wasm': 'binary',
      '.tflite': 'binary',
      '.webp': 'dataurl',
      '.wav': 'dataurl',
      '.gif': 'dataurl',
    },
    external: ['*.woff2'],
    bundle: true,
    outfile: web + '/app.js',
    minify: true,
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
  })
}
build().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
