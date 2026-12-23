// Clients that are not Artery's: Node's WebSocket, fetch and, for peers that
// misbehave, a bare TCP socket. try.sh runs one scenario at a time.
import net from "node:net"
import { randomBytes } from "node:crypto"

const [scenario, url, ...rest] = process.argv.slice(2)
const ws = url.replace("http", "ws")
const token = process.env.LIVE_TOKEN
const auth = { Authorization: `Bearer ${token}` }

let failed = false
const expect = (name, wanted, got) => {
  const same = JSON.stringify(wanted) === JSON.stringify(got)
  if (!same) failed = true
  console.log(same ? `ok    ${name}` : `FAIL  ${name}: wanted ${JSON.stringify(wanted)}, got ${JSON.stringify(got)}`)
}
const sleep = ms => new Promise(done => setTimeout(done, ms))
setTimeout(() => { console.log(`FAIL  ${scenario}: timed out`); process.exit(1) }, 25_000).unref()

// A socket whose messages can be awaited one by one.
const open = (path, headers) => new Promise((done, refuse) => {
  const socket = new WebSocket(ws + path, headers ? { headers } : undefined)
  const inbox = [], waiting = []
  socket.onmessage = e => {
    const message = JSON.parse(e.data)
    waiting.length ? waiting.shift()(message) : inbox.push(message)
  }
  socket.next = () => inbox.length ? Promise.resolve(inbox.shift()) : new Promise(r => waiting.push(r))
  socket.say = message => socket.send(JSON.stringify(message))
  socket.closed = new Promise(r => (socket.onclose = e => r(e.code)))
  socket.onopen = () => done(socket)
  socket.onerror = () => refuse(new Error("refused"))
})
const join = async (path, headers) => {
  const socket = await open(path, headers)
  socket.hello = await socket.next()
  return socket
}
const publish = (topic, data, headers = auth) =>
  fetch(`${url}/publish?topic=${topic}`, { method: "POST", headers, body: data })

// A TCP peer that sends a request and then stops reading.
const deaf = request => new Promise(done => {
  const { hostname, port } = new URL(url)
  const socket = net.connect(Number(port), hostname, () => socket.write(request))
  socket.once("data", () => { socket.pause(); done(socket) })
  socket.on("error", () => {})
})
const frame = text => {
  const payload = Buffer.from(text), mask = randomBytes(4)
  const body = Buffer.from(payload.map((b, i) => b ^ mask[i % 4]))
  return Buffer.concat([Buffer.from([0x81, 0x80 | payload.length]), mask, body])
}

const scenarios = {
  async chat() {
    const ana = await join("/ws?name=ana"), bia = await join("/ws?name=bia")
    expect("a socket starts on the room", ["subscribed", "chat/lobby"], [ana.hello.op, ana.hello.topic])
    ana.say({ op: "message", data: "oi" })
    expect("the sender sees the message", "ana: oi", (await ana.next()).data)
    expect("the other client sees it", "ana: oi", (await bia.next()).data)
    bia.say({ op: "message", data: "olá" })
    expect("and the other way round", "bia: olá", (await ana.next()).data)
    await bia.next()
    expect("an HTTP publish is accepted", 200, (await publish("chat/lobby", "from http")).status)
    const last = await ana.next()
    expect("and reaches the sockets", "from http", last.data)

    ana.say({ op: "subscribe", topic: "users/bia" })
    expect("another user's topic is denied", "denied", (await ana.next()).code)
    ana.say({ op: "subscribe", topic: "secret" })
    expect("a topic without a rule is denied", "denied", (await ana.next()).code)
    ana.say({ op: "publish", topic: "chat/lobby", data: "direct" })
    expect("publishing from a client is off", "denied", (await ana.next()).code)
    ana.send("not json")
    expect("a bad message gets an error", "bad_message", (await ana.next()).code)

    ana.close()
    await ana.closed
    await publish("chat/lobby", "while you were away")
    const back = await join(`/ws?name=ana&after=${last.id}`)
    expect("a socket that resumes gets what it missed", "while you were away", (await back.next()).data)
    back.say({ op: "subscribe", topic: "chat/lobby", after: 1 })
    await back.next()
    expect("and is told when it cannot", "gap", (await back.next()).op)
  },

  async refusals() {
    expect("a wrong token is refused", 401, (await publish("chat/lobby", "x", { Authorization: "Bearer nope" })).status)
    expect("no token is refused", 401, (await publish("chat/lobby", "x", {})).status)
    const evil = await open("/ws?name=eve", { Origin: "http://evil.test" }).then(() => "open", e => e.message)
    expect("another site's page cannot open a socket", "refused", evil)
    const own = await join("/ws?name=ana", { Origin: url })
    expect("the server's own page can", "subscribed", own.hello.op)
    own.send(JSON.stringify({ op: "message", data: "x".repeat(10_000) }))
    expect("an oversized message closes with 1009", 1009, await own.closed)
    const binary = await join("/ws?name=ana")
    binary.send(new Uint8Array([1, 2, 3]))
    expect("a binary message closes with 1003", 1003, await binary.closed)
    expect("a socket needs a name", "refused", await open("/ws").then(() => "open", e => e.message))
  },

  async slow() {
    const listeners = async () => Number(await (await fetch(`${url}/listeners?topic=chat/flood`, { headers: auth })).text())
    const host = new URL(url).host
    const socket = await deaf(`GET /ws?name=slow HTTP/1.1\r\nHost: ${host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${randomBytes(16).toString("base64")}\r\n\r\n`)
    socket.write(frame(JSON.stringify({ op: "subscribe", topic: "chat/flood" })))
    const stream = await deaf(`GET /events?topic=chat/flood HTTP/1.1\r\nHost: ${host}\r\n\r\n`)
    const fine = await join("/ws?name=fine")
    fine.say({ op: "subscribe", topic: "chat/flood" })
    await fine.next()
    await sleep(100)
    expect("three listeners before the flood", 3, await listeners())
    const data = "x".repeat(60_000)
    let received = 0
    for (let i = 0; i < 400; i++) {
      await publish("chat/flood", data)
      received += (await fine.next()).data.length === data.length ? 1 : 0
    }
    expect("a client that reads gets everything", 400, received)
    await sleep(200)
    expect("the ones that do not are dropped", 1, await listeners())
    socket.destroy()
    stream.destroy()
    fine.close()
  },

  async gone() {
    const response = await fetch(`${url}/listeners?topic=chat/lobby`, { headers: auth })
    expect("closed connections stop listening", "0", await response.text())
  },

  async latency() {
    const a = await join("/ws?name=a"), b = await join("/ws?name=b")
    const times = async send => {
      const seen = []
      for (let i = 0; i < 300; i++) {
        const start = performance.now()
        send(i)
        await b.next()
        seen.push(performance.now() - start)
        await a.next()
      }
      seen.sort((x, y) => x - y)
      return { median: seen[150], p99: seen[297] }
    }
    const show = (name, t) => console.log(`      ${name}: median ${t.median.toFixed(2)} ms, p99 ${t.p99.toFixed(2)} ms`)
    const socket = await times(i => a.say({ op: "message", data: String(i) }))
    const http = await times(i => publish("chat/lobby", String(i)))
    show("socket to socket", socket)
    show("HTTP publish to socket", http)
    expect("messages arrive within 30 ms", true, socket.p99 < 30 && http.p99 < 30)
    a.close()
    b.close()
  },

  // Stays connected until the server says goodbye.
  async stop() {
    const socket = await join("/ws?name=ana")
    console.log("ready")
    expect("a stopping server closes sockets with 1001", 1001, await socket.closed)
  },
}

await scenarios[scenario](...rest)
process.exit(failed ? 1 : 0)
