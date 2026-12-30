// Appended to the local TensorFlow Lite runtime by scripts/media-build.cjs.
let model
self.onmessage = async ({ data }) => {
  try {
    if (data.wasm) {
      model = await createTFLiteModule({
        wasmBinary: data.wasm,
        print: () => {},
        printErr: () => {},
      })
      model.HEAPU8.set(data.weights, model._getModelBufferMemoryOffset())
      if (model._loadModel(data.weights.length)) throw Error()
      model._setKernelSize(1)
      model._setUseSoftmax(0)
      model._setUsePadding(0)
      model._setInterpolation(1)
      model._setThresholdWithoutSoftmax(0.55)
      self.postMessage('ready')
      return
    }
    model.HEAPU8.set(data, model._getInputImageBufferOffset())
    if (model._exec(256, 144)) throw Error()
    const offset = model._getOutputImageBufferOffset()
    const mask = new Uint8ClampedArray(
      model.HEAPU8.buffer,
      offset,
      256 * 144 * 4,
    ).slice()
    self.postMessage(mask, [mask.buffer])
  } catch {
    self.postMessage('failed')
  }
}
