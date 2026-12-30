const fs = require('node:fs')
const noise = '@sapphi-red/web-noise-suppressor/'
const segmentation =
  '@dannadori/googlemeet-segmentation-tflite-worker-js/resources/'
// The same signed, same-origin bundle can be loaded in the audio worklet
// without a CDN or permitting arbitrary blob scripts in the page.
// The worklet receives its WASM in memory. No URL resolution is needed.
const processor = fs
  .readFileSync(require.resolve(noise + 'rnnoiseWorklet.js'), 'utf8')
  .replace(/\/\/# sourceMappingURL=.*/g, '')
  .replaceAll('import.meta.url', '""')
module.exports = {
  banner: {
    js: `if(typeof AudioWorkletProcessor==="function"){
 ((registerProcessor)=>{\n${processor}\n})((name,Base)=>registerProcessor(name,class extends Base {
  process(...args){
   const active=super.process(...args)
   if(this.processor&&!this.ack){this.ack=true;this.port.postMessage("ready")}
   return active
  }
 }))
 }else{`,
  },
  footer: { js: '}' },
  plugins: [
    {
      name: 'offline-media',
      setup(build) {
        build.onResolve({ filter: /^gnode-segmenter$/ }, () => ({
          path: 'segmenter',
          namespace: 'media',
        }))
        build.onLoad({ filter: /.*/, namespace: 'media' }, () => ({
          loader: 'text',
          contents:
            fs.readFileSync(
              require.resolve(segmentation + 'tflite.js'),
              'utf8',
            ) +
            '\n' +
            fs.readFileSync('ui/segment-worker.js', 'utf8'),
          watchFiles: ['ui/segment-worker.js'],
        }))
      },
    },
  ],
}
