// Regenerate the three original, loopable in-chat greetings with node scripts/welcome-gifs.cjs.
const sharp = require('sharp')
const fs = require('node:fs')
const ink = '#20203e'
const circle = (x, y, r, fill) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`
const group = (transform, body) => `<g transform="${transform}">${body}</g>`
const path = (d, fill, stroke = 'none', width = 4) =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`
function frame(kind, t) {
  const wave = Math.sin(t * 3),
    bounce = (1 - Math.cos(t * 2)) / 2
  const cat = kind === 1,
    bird = kind === 2
  const u = t / (2 * Math.PI)
  const ramp = (x) => Math.max(0, Math.min(1, x))
  const kiss = ramp((u - 0.08) * 5) * ramp((0.49 - u) * 9)
  const heart = ramp((u - 0.33) / 0.56)
  const flight = Math.sin(Math.PI * ramp((u - 0.17) / 0.56))
  const squash =
    Math.sin(Math.PI * ramp(u / 0.17)) +
    0.85 * Math.sin(Math.PI * ramp((u - 0.73) / 0.12))
  const land = Math.sin(Math.PI * ramp((u - 0.85) / 0.15))
  const tone = ['#63f1ce', '#c9afff', '#ffdf6b'][kind]
  const shadow = ['#25bfbf', '#9383ea', '#ffac59'][kind]
  const blush = cat ? '#fa84c6' : '#ff899f'
  let body = cat
    ? path(
        'M39 74 Q28 17 49 28 L78 45 Q94 41 110 45 L140 28 Q158 22 150 76Z',
        tone,
        ink,
        5,
      )
    : bird
      ? path('M82 52 Q50 12 91 36 Q105 11 115 27 Q119 34 104 51Z', tone, ink, 5)
      : group(
          `rotate(${wave * 9},94,52)`,
          path(
            'M94 56 Q103 25 72 18 M94 42 Q121 13 135 31 Q121 50 94 42',
            tone,
            ink,
            5,
          ) +
            circle(72, 18, 10, ink) +
            circle(72, 18, 6, '#feef8a'),
        )
  body += path(
    'M31 110 Q28 44 92 43 Q154 40 157 110 Q163 154 139 162 Q105 174 53 163 Q24 155 31 110Z',
    shadow,
    ink,
    5,
  )
  body += path(
    'M34 109 Q31 47 92 46 Q150 43 154 109 Q144 157 68 151 Q30 143 34 109Z',
    tone,
  )
  body += path('M48 78 Q54 65 68 62', 'none', '#ffffff', 6)
  for (const x of [69, 117]) {
    if (cat && (kiss > 0.6 || (x === 117 && heart > 0 && heart < 0.54)))
      body += path('M' + (x - 8) + ' 98 q8 -12 16 0', 'none', ink, 5)
    else
      body += group(
        `translate(${x},96) scale(1,${Math.cos(t) < -0.965 ? 0.15 : 1})`,
        circle(0, 0, 8, ink) + circle(-2, -3, 2.7, 'white'),
      )
    body += group(
      `translate(${x + (x < 90 ? -13 : 13)},112) scale(1.6,1)`,
      circle(0, 0, 6, blush),
    )
  }
  body += bird
    ? path('M80 109 Q93 99 106 109 L94 120 Q89 121 80 109', '#ff8551', ink, 3)
    : cat && kiss > 0.5
      ? path('M90 105 q12 1 3 6 q10 5 -3 7', 'none', ink, 4)
      : cat
        ? path('M80 109 Q86 119 93 109 Q100 119 106 109', 'none', ink, 4)
        : path(
            'M82 108 Q95 114 104 108 Q100 129 90 121 Q83 117 82 108',
            '#ff8f9e',
            ink,
            4,
          )
  const paw = path(
    'M-14 0 C-20 -23 -10 -37 3 -37 Q19 -35 15 -7 Q15 9 2 13 Q-9 12 -14 0Z',
    tone,
    ink,
    5,
  )
  let transform,
    spark = '',
    width = 57
  const star = path(
    'M0 -14 L5 -4 L13 0 L4 4 L0 15 L-4 4 L-13 0 L-4 -4Z',
    '#fff483',
    ink,
    2,
  )
  if (cat) {
    const tucked = kiss * 0.92
    for (const side of [-1, 1]) {
      const x = 93 + side * (40 - 23 * tucked)
      body += group(
        `translate(${x},${150 - 11 * tucked}) rotate(${-side * (44 - 24 * tucked)})`,
        paw + circle(0, -17, 7, blush),
      )
    }
    transform = `rotate(${-7 * kiss + 5 * Math.sin(Math.PI * heart)} 94 144)`
    if (heart > 0 && heart < 1) {
      const scale = 2.3 * Math.sin(Math.PI * Math.pow(heart, 0.75))
      spark += group(
        `translate(${94 + 70 * Math.sin(1.55 * heart)},${113 - 92 * heart}) scale(${scale})`,
        path(
          'M0 10 Q-20 -4 -9 -10 Q-3 -13 0 -6 Q6 -15 12 -8 Q18 0 0 10',
          '#ff75ab',
          ink,
          1.8,
        ) + circle(-6, -6, 2, '#fff'),
      )
    }
  } else if (bird) {
    const flap = flight * (64 + 44 * Math.sin(5 * t))
    for (const side of [-1, 1]) {
      body += group(
        `translate(${94 + side * 50},127) rotate(${side * (163 - flap)})`,
        paw,
      )
      body += group(
        `translate(${95 + side * 27},${164 + flight * 5}) rotate(${side * (10 + flight * 20)})`,
        path(
          'M-12 3 Q-8 -10 10 -2 Q19 6 10 8 L-7 8 Q-14 8 -12 3',
          '#ff9b48',
          ink,
          4,
        ),
      )
      if (flight > 0.1)
        spark += group(
          `translate(${95 + side * 72},${165 - 23 * flight}) scale(${0.7 * flight})`,
          star,
        )
      if (u > 0.7 && squash > 0.01)
        spark += group(
          `translate(${94 + side * (65 + 9 * squash)},169) scale(${squash})`,
          circle(0, 0, 8, '#e5f7ff') + circle(10 * side, 2, 5, '#a7d9ed'),
        )
    }
    width -= 26 * flight
    transform = `translate(95,${174 - 33 * flight - 9 * land}) scale(${1 + 0.12 * squash - 0.13 * flight},${1 - 0.22 * squash - 0.14 * flight}) translate(-95,-174)`
  } else {
    body += group('translate(49,146) rotate(52)', paw)
    body += group(`translate(146,139) rotate(${24 + wave * 32})`, paw)
    transform = `translate(0,${5 - bounce * 10}) rotate(${4 * Math.sin(t)} 95 155)`
    for (let i = 0; i < 3; i++) {
      const v = (u + i / 3) % 1
      spark += group(
        `translate(${[21, 163, 31][i]},${113 - 86 * v}) scale(${Math.sin(Math.PI * v)})`,
        star,
      )
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192" stroke-linejoin="round" stroke-linecap="round"><ellipse cx="94" cy="177" rx="${width}" ry="6" fill="#252944"/>${group(transform, body)}${spark}</svg>`
}
async function generate() {
  for (const [k, name] of ['sprout', 'kitten', 'chick'].entries()) {
    const frames = []
    for (let i = 0; i < 20; i++)
      frames.push(
        await sharp(Buffer.from(frame(k, (i * Math.PI) / 10)))
          .ensureAlpha()
          .raw()
          .toBuffer(),
      )
    const out = 'assets/hello-' + name + '.gif'
    await sharp(Buffer.concat(frames), {
      raw: { width: 192, height: 192 * 20, pageHeight: 192, channels: 4 },
    })
      .gif({
        loop: 0,
        delay: 100,
        colours: 48,
        dither: 0,
        interFrameMaxError: 14,
        effort: 10,
      })
      .toFile(out)
    console.log(
      out,
      (await sharp(out, { animated: true }).metadata()).pages,
      fs.statSync(out).size,
    )
  }
}
generate().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
