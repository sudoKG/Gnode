const $ = (q) => document.querySelector(q)
const secret = location.hash.slice(1) || sessionStorage.getItem('access')
if (secret) sessionStorage.setItem('access', secret)
history.replaceState(null, '', '/')
const editor = $('#editor'),
  form = $('form'),
  claim = $('#claim')
let hosts = [],
  pending = false,
  current,
  previous
function node(parent, tag, text, cl) {
  const el = document.createElement(tag)
  el.textContent = text
  if (cl) el.className = cl
  parent.append(el)
  return el
}
function draw() {
  $('#summary').textContent =
    hosts.filter((h) => h.online).length +
    ' running · ' +
    hosts.length +
    ' configured · ' +
    hosts.reduce((n, x) => n + x.active, 0) +
    ' connected accounts across Networks'
  const list = $('#hosts')
  if (previous === JSON.stringify(hosts)) return
  previous = JSON.stringify(hosts)
  list.replaceChildren()
  if (!hosts.length)
    node(
      list,
      'article',
      'Create a Network, then use its private invite to claim ownership in Gnode.',
      'empty',
    )
  for (const h of hosts) {
    const card = node(list, 'article', '')
    node(
      card,
      'small',
      h.online ? '● RUNNING' : '○ STOPPED',
      h.online ? 'running' : '',
    )
    node(card, 'h2', h.name)
    node(
      card,
      'p',
      'TCP ' +
        h.port +
        ' · ' +
        (h.internet
          ? h.announced
            ? 'Internet announced'
            : 'Internet pending'
          : 'Direct address') +
        (h.auto ? ' · Auto-start' : ''),
    )
    const counts = node(card, 'div', '', 'counts')
    for (const [n, label] of [
      [h.active, 'Online'],
      [h.members, 'Members'],
      [h.channels, 'Channels'],
    ]) {
      const cell = node(counts, 'div', '')
      node(cell, 'b', n)
      node(cell, 'span', label)
    }
    if (h.error) node(card, 'p', h.error, 'error')
    const actions = node(card, 'div', '', 'actions')
    function button(title, op, cl) {
      node(actions, 'button', title, cl).onclick = () => {
        if (op === 'edit') return edit(h)
        if (
          ['restart', 'stop'].includes(op) &&
          !confirm(
            title + ' ' + h.name + '? Connected members will be disconnected.',
          )
        )
          return
        call({ op, key: h.key })
      }
    }
    if (h.online) {
      if (!h.claimed) button('Claim ownership', 'claim', 'primary')
      button('Restart', 'restart')
      button('Stop', 'stop')
    } else {
      button('Start', 'start', 'primary')
      button('Configure', 'edit')
    }
  }
}
async function call(data) {
  if (pending) return
  pending = true
  try {
    const res = await fetch('/api', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + secret,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    })
    if (res.status === 403)
      throw Error(
        'Reopen the private link printed by the current manager process.',
      )
    const result = await res.json()
    if (result.error) throw Error(result.error)
    if (data.op !== 'status' || $('#error').dataset.offline === 'true')
      $('#error').textContent = ''
    hosts = result.hosts
    draw()
    if (result.invite) {
      $('textarea').value = result.invite
      $('#copy').textContent = 'Copy invite'
      claim.showModal()
    }
  } catch (e) {
    $('#error').textContent = e.message
    $('#error').dataset.offline = String(data.op === 'status')
    if (data.op === 'status')
      $('#summary').textContent = 'Manager unavailable · last known state'
  } finally {
    pending = false
  }
}
function edit(h) {
  current = h
  form.reset()
  $('#title').hidden = !!h
  form.elements.label.disabled = !!h
  let port = 45821
  while (hosts.some((x) => x.port === port)) port++
  form.elements.port.value = h?.port || port
  form.elements.auto.checked = !!h?.auto
  form.elements.internet.checked = !!h?.internet
  $('#editor h2').textContent = h ? 'Configure ' + h.name : 'New Network'
  $('#submit').textContent = h ? 'Save changes' : 'Create and start'
  editor.showModal()
}
form.onsubmit = (e) => {
  e.preventDefault()
  if (pending) return
  const v = form.elements
  editor.close()
  call({
    op: current ? 'configure' : 'create',
    key: current?.key,
    name: v.label.value,
    port: +v.port.value,
    auto: v.auto.checked,
    internet: v.internet.checked,
  })
}
$('#create').onclick = () => edit()
for (const b of document.querySelectorAll('.dismiss'))
  b.onclick = () => b.closest('dialog').close()
$('#copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('textarea').value)
    $('#copy').textContent = 'Copied'
  } catch {
    $('textarea').select()
  }
}
claim.onclose = () => {
  $('textarea').value = ''
}
call({ op: 'status' })
setInterval(() => {
  if (!document.hidden) call({ op: 'status' })
}, 3000)
