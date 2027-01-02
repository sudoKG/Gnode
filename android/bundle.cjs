const esbuild = require('esbuild')
const fs = require('node:fs')
const out = '.cache/mobile/assets'
fs.mkdirSync(out, { recursive: true })
async function build() {
  await esbuild.build({
    platform: 'node',
    loader: { '.gif': 'dataurl' },
    target: 'node18',
    entryPoints: ['android/runtime.cjs'],
    // Node.js Mobile 18 supports Node-API 9. Use the matching Android build.
    alias: { 'udx-native': require.resolve('udx-native') },
    bundle: true,
    outfile: out + '/engine.cjs',
    plugins: [
      {
        name: 'android',
        setup(build) {
          build.onLoad({ filter: /sodium-native[\\/]binding\.js$/ }, () => ({
            contents:
              "const native={exports:{}};process.dlopen(native,process.argv[3]+'/libsodium_gnode.so');module.exports=native.exports",
          }))
          build.onLoad({ filter: /udx-native[\\/]binding\.js$/ }, () => ({
            contents:
              "const native={exports:{}};process.dlopen(native,process.argv[3]+'/libudx_gnode.so');module.exports=native.exports",
          }))
        },
      },
    ],
  })
  // Node.js Mobile 18 rejects these regex literals while parsing the entire
  // engine, even inside unused functions. Guard the final bundle, including deps.
  const engine = fs.readFileSync(out + '/engine.cjs', 'utf8')
  if (/(?:^|[^\\])(?:\\\\)*\\[pP]\{/.test(engine))
    throw Error(
      'Android engine contains an unsupported Unicode property escape',
    )
  await esbuild.build({
    ...require('../scripts/media-build.cjs'),
    entryPoints: ['android/app.jsx'],
    loader: {
      '.wasm': 'binary',
      '.tflite': 'binary',
      '.webp': 'dataurl',
      '.wav': 'dataurl',
      '.gif': 'dataurl',
    },
    target: 'chrome90',
    jsx: 'automatic',
    bundle: true,
    outfile: out + '/app.js',
    minify: true,
    external: ['*.woff2'],
    define: { 'process.env.NODE_ENV': '"production"' },
  })
  fs.copyFileSync('ui/youtube.html', out + '/youtube.html')
  fs.copyFileSync('android/index.html', out + '/index.html')
  fs.copyFileSync('assets/mark.svg', out + '/mark.svg')
  for (const font of ['inter', 'manrope'])
    fs.copyFileSync(
      'node_modules/@fontsource-variable/' +
        font +
        '/files/' +
        font +
        '-latin-wght-normal.woff2',
      out + '/' + font + '.woff2',
    )
  fs.cpSync('android/res/drawable', '.cache/mobile/res/drawable', {
    recursive: true,
  })
  const sharp = require('sharp')
  fs.mkdirSync('.cache/mobile/res/drawable-xxxhdpi', { recursive: true })
  await sharp('dist/icon.png')
    .resize(192, 192)
    .png()
    .toFile('.cache/mobile/res/drawable-xxxhdpi/icon.png')
}
build().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
