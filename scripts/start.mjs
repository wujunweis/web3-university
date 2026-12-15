// One isolated development campus. Never reuse a process already listening on the RPC port.
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { createServer } from 'node:http'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve, sep, extname } from 'node:path'
import { build } from 'vite'
import { createChain } from '../server/chain.mjs'
import { createApi } from '../server/api.mjs'
import { seeds } from '../server/seed.mjs'

const host = '127.0.0.1'
const port = Number(process.env.CAMPUS_PORT || 5280)
const rpcPort = Number(process.env.CAMPUS_RPC_PORT || 8546)
if (![port, rpcPort].every(n => Number.isInteger(n) && n > 1023 && n <= 65535) || port === rpcPort) {
  throw new Error('Choose two distinct unprivileged ports.')
}
const origin = 'http://' + host + ':' + port
const rpcUrl = 'http://' + host + ':' + rpcPort
const dist = resolve('dist', String(port))
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webp': 'image/webp', '.glb': 'model/gltf-binary' }
let api
let node
let stopping = false
const web = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Security-Policy', "default-src 'self'; connect-src 'self' blob: " + rpcUrl + "; img-src 'self' blob: data: https: http:; media-src 'self' https: http:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
  try {
    if (req.headers.host !== host + ':' + port) return res.writeHead(403).end()
    if (req.url.startsWith('/api/')) return await api.handle(req,res)
    const route = new URL(req.url, origin).pathname
    const file = resolve(dist, '.' + (route === '/' ? '/index.html' : route))
    const type = mime[extname(file)]
    if (!type || !file.startsWith(dist + sep) || !['GET','HEAD'].includes(req.method)) return res.writeHead(404).end()
    const content = await readFile(file)
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': content.length }).end(content)
  } catch (e) {
    if (!res.headersSent) res.writeHead(e.code === 'ENOENT' ? 404 : 500)
    res.end()
  }
})
function shutdown(status) {
  if (stopping) return
  stopping = true
  web.close()
  web.closeAllConnections()
  node?.kill()
  api?.close()
  process.exitCode = status
}
process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))

async function start() {
  await build({
    logLevel: 'warn', build: {outDir: dist},
    define: { 'import.meta.env.VITE_CAMPUS_RPC': JSON.stringify(rpcUrl) },
  })
  if (stopping) return
  node = spawn(process.execPath, ['node_modules/@foundry-rs/anvil/bin.mjs', '--host', host,
    '--port', String(rpcPort), '--chain-id', '1337', '--accounts', '2', '--allow-origin', origin],
    { env: { PATH: process.env.PATH, NO_COLOR: '1' }, stdio: ['ignore','pipe','ignore'] })
  node.once('exit', () => {
    if (!stopping) {
      console.error('The isolated Anvil process stopped. Check that port ' + rpcPort + ' is free.')
      shutdown(1)
    }
  })
  // Discard Anvil credentials and RPC logs. Require a startup message from this child.
  const lines = createInterface({input:node.stdout})
  const timer = setTimeout(() => node.kill(), 12000)
  let listening = false
  for await (const line of lines) {
    if (line.includes('Listening on ' + host + ':' + rpcPort)) { listening = true; break }
  }
  clearTimeout(timer)
  node.stdout.resume()
  if (!listening || stopping) throw new Error('Could not start a new campus node.')
  const chain = await createChain(rpcUrl)
  await mkdir('.data', {recursive:true, mode:0o700})
  const dbPath = resolve('.data', chain.addresses.university + '.sqlite')
  api = await createApi({ chain, dbPath, origin, seeds })
  if (stopping) { api.close(); return }
  web.once('error', err => { console.error(err.message); shutdown(1) })
  web.listen(port, host, () => console.log('WJW University ready at ' + origin + ' · local test chain 1337 · ' + rpcUrl))
}
start().catch(error => { console.error(error.message); shutdown(1) })
