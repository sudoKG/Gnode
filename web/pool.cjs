// Browser members never advertise replicas, receive hosting keys or listen for TCP.
module.exports = class PrimaryOnly {
  constructor(client) {
    this.client = client
  }
  async resume() {}
  candidates() {
    return [{ target: { web: true }, key: this.client.key }]
  }
  primary(state) {
    const c = this.client
    if (c.home?.sharing?.version > state.sharing?.version)
      throw Error('Outdated host state')
    c.home = c.meta = state
  }
  connected() {}
  disconnected() {}
  async stop() {}
}
