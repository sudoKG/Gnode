// Feed the existing WebRTC video transceiver. No frame goes to disk or to a website.
export function capturePhone(stop) {
  let closed = false,
    clock,
    video,
    rejectOpen,
    live = false
  const canvas = document.createElement('canvas'),
    ctx = canvas.getContext('2d')
  function close() {
    if (closed) return
    closed = true
    clearTimeout(clock)
    delete window.gnodeProjection
    Phone.shareScreen(false)
    video?.getTracks().forEach((t) => t.stop())
    rejectOpen?.(Error('Screen sharing stopped'))
  }
  const ready = new Promise((resolve, reject) => {
    rejectOpen = reject
    if (!canvas.captureStream || !Phone.shareScreen) {
      reject(Error('Screen sharing needs an updated Android app and WebView.'))
      return
    }
    const fail = () => {
      if (closed) return
      close()
      stop()
    }
    clock = setTimeout(fail, 60000)
    window.gnodeProjection = (allowed) => {
      if (closed) return
      clearTimeout(clock)
      if (!allowed) return fail()
      const start = Date.now()
      async function frame() {
        if (closed) return
        try {
          const jpeg = Phone.screenFrame()
          if (jpeg === null && (live || Date.now() - start > 6000))
            return fail()
          if (!live && Date.now() - start > 12000) return fail()
          if (jpeg) {
            const img = new Image()
            img.src = 'data:image/jpeg;base64,' + jpeg
            await img.decode()
            if (closed) return
            if (!video) {
              canvas.width = img.width
              canvas.height = img.height
              video = canvas.captureStream(8)
            }
            ctx.drawImage(img, 0, 0)
            if (!live) {
              live = true
              rejectOpen = null
              resolve(video)
            }
          }
          clock = setTimeout(frame, 90)
        } catch {
          fail()
        }
      }
      frame()
    }
    Phone.shareScreen(true)
  })
  return { ready, close }
}
