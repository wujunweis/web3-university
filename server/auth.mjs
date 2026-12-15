import { createHash, randomBytes } from 'node:crypto'
import { getAddress, isAddress, verifyMessage, zeroAddress } from 'viem'
import { createSiweMessage } from 'viem/siwe'
import { ApiError } from './course-data.mjs'

const ttl = 12 * 60 * 60
const digest = value => createHash('sha256').update(value).digest('hex')
const sessionKey = req => digest(req.headers.cookie?.match(/(?:^|;\s*)campus_session=([a-f0-9]{64})(?:;|$)/)?.[1] ?? '')

function walletAddress(address) {
  if (typeof address !== 'string' || !isAddress(address) || address === zeroAddress) {
    throw new ApiError(400, 'Connect a valid Ethereum address.')
  }
  return getAddress(address)
}

function cookie(res, value, seconds) {
  res.setHeader('Set-Cookie', `campus_session=${value}; HttpOnly; SameSite=Strict; Path=/api; Max-Age=${seconds}`)
}

export function createAuth(db, origin, chain) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS challenges (
      digest TEXT PRIMARY KEY, address TEXT NOT NULL, expires INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS sessions (
      digest TEXT PRIMARY KEY, address TEXT NOT NULL, expires INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS funded (address TEXT PRIMARY KEY) STRICT;
  `)

  function challenge(input) {
    const address = walletAddress(input.address)
    const expires = Date.now() + 5 * 60 * 1000
    const message = createSiweMessage({
      address,
      domain: origin.host,
      scheme: origin.protocol.slice(0, -1),
      uri: origin.origin,
      version: '1',
      chainId: 1337,
      statement: 'Sign in to Web3 University on the local test network.',
      nonce: randomBytes(16).toString('hex'),
      expirationTime: new Date(expires),
    })
    db.prepare('DELETE FROM challenges WHERE expires <= ?').run(Date.now())
    db.prepare('DELETE FROM sessions WHERE expires <= ?').run(Date.now())
    db.prepare('INSERT INTO challenges VALUES (?, ?, ?)').run(digest(message), address, expires)
    return { message }
  }

  const funding = new Map()
  async function fundOnce(address) {
    if (db.prepare('SELECT 1 FROM funded WHERE address = ?').get(address)) return
    if (!funding.has(address)) {
      const task = chain.airdrop(address).then(() => {
        db.prepare('INSERT OR IGNORE INTO funded VALUES (?)').run(address)
      }).finally(() => funding.delete(address))
      funding.set(address, task)
    }
    await funding.get(address)
  }

  function account(req) {
    return db.prepare('SELECT address FROM sessions WHERE digest = ? AND expires > ?')
      .get(sessionKey(req), Date.now())?.address ?? null
  }

  async function login(req, res, input) {
    const address = walletAddress(input.address)
    const { message, signature } = input
    const failed = new ApiError(401, 'The signature is invalid or expired. Request a new sign-in message.')
    if (typeof message !== 'string' || typeof signature !== 'string' || !/^0x[a-fA-F0-9]{130}$/.test(signature)) throw failed
    const key = digest(message)
    const match = 'WHERE digest = ? AND address = ? AND expires > ?'
    if (!db.prepare('SELECT 1 FROM challenges ' + match).get(key, address, Date.now())) throw failed
    const valid = await verifyMessage({ address, message, signature }).catch(() => false)
    // Consume only once after asynchronous verification, before granting any privileges.
    if (!valid || !db.prepare('DELETE FROM challenges ' + match).run(key, address, Date.now()).changes) throw failed
    await fundOnce(address)
    const token = randomBytes(32).toString('hex')
    db.prepare('DELETE FROM sessions WHERE digest = ?').run(sessionKey(req))
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(digest(token), address, Date.now() + ttl * 1000)
    cookie(res, token, ttl)
    return { address }
  }

  function logout(req, res) {
    db.prepare('DELETE FROM sessions WHERE digest = ?').run(sessionKey(req))
    cookie(res, '', 0)
    return { address: null }
  }

  return { challenge, account, login, logout }
}
