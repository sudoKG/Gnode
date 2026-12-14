const fs = require('node:fs')
const input = fs
  .readFileSync('gnode-astra-prompt.txt', 'utf8')
  .replaceAll('\r', '')
let md = `# Feature parity

The baseline is the supplied inventory and public desktop documentation. Discord's [guide](https://support.discord.com/hc/en-us/articles/360045138571-Beginner-s-Guide-to-Discord) describes channel types and drop-in media. The [desktop changelog](https://discord.com/tags/changelog), [conversation pins](https://discord.com/blog/adding-the-discord-updates-you-want-to-see), [profile and friend changes](https://discord.com/blog/discord-update-august-11-2026-changelog) and [interaction model](https://docs.discord.com/developers/interactions/overview) expand the comparison. No claim of exhaustive knowledge of private or staged rollouts.

Open means outstanding or no implementation evidence. Built means integrated with verification pending. Partial means a subset. Tested covers only the scenarios listed in TESTING.md. See KNOWN_LIMITATIONS.md for boundaries.

`
const states = fs.existsSync('scripts/status.json')
  ? require('./status.json')
  : {}
for (const section of input
  .split('# 7. ')[1]
  .split('# 8. ')[0]
  .split('## ')
  .slice(1)
  .concat([
    'Additional desktop features\n- Favorite channels\n- Pinned DMs\n- Friend request notes\n- Profile visibility controls\n- Spoiler channels\n- System-wide echo cancellation\n- Game mentions',
  ])) {
  md += '## ' + section.split('\n')[0] + '\n\n|Feature|Status|\n|---|---|\n'
  for (const [, label] of section.matchAll(/^- (.+?)\.?$/gm)) {
    const status =
      Object.keys(states).find((k) => states[k].includes(label)) || 'Open'
    md += '|' + label + '|' + status + '|\n'
  }
  md += '\n'
}
fs.writeFileSync('FEATURE_PARITY.md', md)
