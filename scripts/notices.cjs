const fs = require('node:fs')
let md =
  '# Bundled dependencies\n\nSee package-lock.json for the dependency tree and Electron distribution for Chromium notices.\n'
for (const [dir, p] of Object.entries(
  require('../package-lock.json').packages,
)) {
  if (
    !dir ||
    !fs.existsSync(dir) ||
    (p.dev &&
      !/hls\.js|mediapipe|dannadori|sapphi-red|emoji-mart|sodium|scrypt-js|buffer|events|base64-js|ieee754|react|fontsource|lucide|remark|markdown|rehype|micromark|unified|unist|mdast|hast/.test(
        dir,
      ))
  )
    continue
  const file = fs
    .readdirSync(dir)
    .find((x) => /^(license|licence|ofl)(\.\w+)?$/i.test(x))
  md +=
    '\n## ' +
    dir.split('node_modules/').pop() +
    ' ' +
    p.version +
    ' (' +
    (p.license || 'see distribution') +
    ')\n\n'
  if (file) md += fs.readFileSync(dir + '/' + file, 'utf8') + '\n'
}
md +=
  '\n## Call media runtimes\n\nThe MediaPipe selfie segmentation model (Google), TensorFlow Lite and @shiguredo/rnnoise-wasm (Copyright 2021 Takeru Ohta and Shiguredo Inc.) are distributed under Apache License 2.0, reproduced above. The RNNoise worklet is adapted for offline loading and signals readiness before switching audio.\n\n'
md += fs.readFileSync('assets/rnnoise-license.txt', 'utf8')
fs.writeFileSync('THIRD_PARTY.md', md)
