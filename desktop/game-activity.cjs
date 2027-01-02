// Match known image names locally. Never send process lists, paths or window titles.
const { execFile } = require('node:child_process')
const { join } = require('node:path')
const catalog = {
  'cs2.exe': 'Counter-Strike 2',
  'dota2.exe': 'Dota 2',
  'fortniteclient-win64-shipping.exe': 'Fortnite',
  'valorant-win64-shipping.exe': 'VALORANT',
  'league of legends.exe': 'League of Legends',
  'rocketleague.exe': 'Rocket League',
  'overwatch.exe': 'Overwatch',
  'r5apex.exe': 'Apex Legends',
  'r5apex_dx12.exe': 'Apex Legends',
  'rainbowsix.exe': 'Rainbow Six Siege',
  'gta5.exe': 'Grand Theft Auto V',
  'gta5_enhanced.exe': 'Grand Theft Auto V',
  'minecraft.windows.exe': 'Minecraft',
  'robloxplayerbeta.exe': 'Roblox',
  'eldenring.exe': 'Elden Ring',
  'cyberpunk2077.exe': 'Cyberpunk 2077',
  'helldivers2.exe': 'HELLDIVERS 2',
  'wow.exe': 'World of Warcraft',
  'rustclient.exe': 'Rust',
  'terraria.exe': 'Terraria',
  'stardew valley.exe': 'Stardew Valley',
  'bg3.exe': 'Baldur’s Gate 3',
  'bg3_dx11.exe': 'Baldur’s Gate 3',
  'destiny2.exe': 'Destiny 2',
  'rdr2.exe': 'Red Dead Redemption 2',
  'fallout4.exe': 'Fallout 4',
  'skyrimse.exe': 'Skyrim Special Edition',
  'valheim.exe': 'Valheim',
  'steam_app_1172470.exe': 'Apex Legends',
}
function detect(csv) {
  for (const line of csv.split(/\r?\n/)) {
    const image = /^"([^"]+\.exe)",/i.exec(line)?.[1].toLowerCase()
    if (Object.hasOwn(catalog, image)) return catalog[image]
  }
  return ''
}
function poll(done) {
  execFile(
    join(process.env.SystemRoot, 'System32', 'tasklist.exe'),
    ['/FO', 'CSV', '/NH'],
    { windowsHide: true, timeout: 7000 },
    (err, csv) => done(err ? '' : detect(csv)),
  )
}
function monitor(clients, update, read = poll) {
  let active = false,
    timer,
    generation = 0,
    game = ''
  const sent = new WeakMap()
  function refresh(client) {
    if (client.status !== 'Connected') {
      sent.delete(client)
      return
    }
    if ((sent.get(client) || '') === game) return
    sent.set(client, game)
    client.request('gameActivity', { game }).catch(() => {})
  }
  function publish(name) {
    if (game === name) return
    game = name
    for (const client of clients.values()) refresh(client)
    update()
  }
  function enable(on) {
    if (active === on) return
    active = on
    const seq = ++generation
    clearInterval(timer)
    if (!on) return publish('')
    function scan() {
      read((title) => {
        if (seq === generation) publish(title)
      })
    }
    scan()
    timer = setInterval(scan, 15000)
    timer.unref()
  }
  return { enable, refresh, current: () => game }
}
module.exports = { monitor, detect }
