import { randomInt } from 'node:crypto'
import { open } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { erc721Abi, getAddress, parseAbi, parseEther } from 'viem'
import { createAuth } from './auth.mjs'
import { ApiError, contentHash, courseData, localVideo } from './course-data.mjs'
import { workshopId } from './seed.mjs'

const university = parseAbi([
  'function courses(uint256 id) view returns (address instructor,uint256 price,bytes32 metadataHash)',
  'function isWJW(uint256 id) view returns (bool)',
  'function enrolled(uint256 id,address learner) view returns (bool)',
  'function certificateOf(uint256 id,address learner) view returns (uint256)',
])

async function body(req, limit) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new ApiError(415, 'Send the request as JSON.')
  }
  const chunks = []
  let bytes = 0
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length
    if (bytes > limit) throw new ApiError(413, 'The request is too large. Use a smaller cover image or shorter lessons.')
    chunks.push(chunk)
  }
  let data
  try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { /* Invalid JSON */ }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new ApiError(400, 'Send a JSON object.')
  return data
}

async function streamVideo(req, res, path) {
  const file = await open(path, 'r').catch(() => { throw new ApiError(404, 'Video unavailable.') })
  try {
    const { size } = await file.stat()
    const range = req.headers.range
    let start = 0
    let end = size - 1
    res.setHeader('Accept-Ranges', 'bytes')
    if (range) {
      const parts = /^bytes=(\d*)-(\d*)$/.exec(range)
      if (parts?.[1]) {
        start = Number(parts[1])
        if (parts[2]) end = Math.min(end, Number(parts[2]))
      } else if (parts?.[2]) {
        start = Math.max(0, size - Number(parts[2]))
      } else start = size
      if (start > end) {
        res.setHeader('Content-Range', 'bytes */' + size)
        throw new ApiError(416, 'Requested video range is unavailable.')
      }
      res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`)
    }
    res.writeHead(range ? 206 : 200, { 'Content-Type': 'video/mp4', 'Content-Length': end - start + 1 })
    if (req.method === 'HEAD') return res.end()
    await pipeline(file.createReadStream({ start, end, autoClose: false }), res)
  } finally {
    await file.close()
  }
}

export async function createApi({ chain, dbPath, origin, seeds, mediaDir = fileURLToPath(new URL('../media/', import.meta.url)) }) {
  const site = new URL(origin)
  const db = new DatabaseSync(dbPath)
  const videos = new Map()
  const read = (functionName, id, ...args) => chain.client.readContract({
    address: chain.addresses.university, abi: university, functionName, args: [BigInt(id), ...args],
  })
  const auth = createAuth(db, site, chain)
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS courses (
      id INTEGER PRIMARY KEY CHECK (id > 0),
      address TEXT NOT NULL,
      metadata TEXT NOT NULL CHECK (json_valid(metadata)),
      published INTEGER NOT NULL CHECK (published IN (0,1))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS progress (
      course_id INTEGER NOT NULL REFERENCES courses(id),
      address TEXT NOT NULL,
      lesson INTEGER NOT NULL CHECK (lesson >= 0),
      PRIMARY KEY (course_id, address, lesson)
    ) STRICT;
  `)
  const lookup = db.prepare('SELECT * FROM courses WHERE id = ?')
  const insert = db.prepare('INSERT INTO courses (id,address,metadata,published) VALUES (?,?,?,?)')
  const progress = db.prepare('SELECT lesson FROM progress WHERE course_id = ? AND address = ? ORDER BY lesson')

  function courseFrom(row) {
    return {
      id: row.id, address: row.address, ...JSON.parse(row.metadata), metadataHash: contentHash(row.metadata),
      enrolled: false, completed: [], certificate: 0,
    }
  }

  async function verifyCourse(course) {
    const [[instructor, price, hash], isWJW] = await Promise.all([read('courses', course.id), read('isWJW', course.id)])
    if (getAddress(instructor) !== course.address || price !== parseEther(String(course.price)) ||
        hash !== course.metadataHash || !isWJW || course.currency !== 'WJW') {
      throw new ApiError(409, 'The contract does not match this course yet. Check the publication transaction and retry.')
    }
    const owner = await chain.client.readContract({
      address: chain.addresses.courseToken, abi: erc721Abi, functionName: 'ownerOf', args: [BigInt(course.id)],
    })
    if (getAddress(owner) !== course.address) throw new ApiError(409, 'The instructor does not own this course token.')
  }

  async function view(row, address, detail = false) {
    const course = courseFrom(row)
    if (address) {
      await verifyCourse(course)
      course.enrolled = await read('enrolled', row.id, address)
      if (course.enrolled) {
        course.completed = progress.all(row.id, address).map(item => item.lesson)
        course.certificate = Number(await read('certificateOf', row.id, address))
      }
    }
    if (!detail || !(course.enrolled || address === course.address)) {
      course.lessons = course.lessons.map(({ title, minutes }) => ({ title, minutes }))
    }
    return course
  }

  try {
    for (const seed of seeds) {
      const { id } = seed
      if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Invalid seed ID.')
      const metadata = courseData(seed, true)
      const instructor = id === workshopId ? chain.wjwInstructor : chain.instructor
      const course = courseFrom({ id, address: getAddress(instructor), metadata })
      const existing = lookup.get(id)
      if (existing) {
        if (existing.metadata !== metadata || existing.address !== course.address || !existing.published) {
          throw new Error('Conflicting seed course ' + id)
        }
      } else {
        await chain.publishSeed(id, parseEther(String(course.price)), course.metadataHash)
      }
      await verifyCourse(course)
      if (!existing) insert.run(id, course.address, metadata, 1)
      for (const { video } of course.lessons) {
        if (!video || !localVideo.test(video)) continue
        if (!videos.has(video)) videos.set(video, new Set())
        videos.get(video).add(id)
      }
    }
  } catch (error) {
    db.close()
    throw error
  }

  async function routes(req, res) {
    const { method } = req
    const path = req.url.split('?')[0]
    if (req.headers.host !== site.host || (req.headers.origin && req.headers.origin !== site.origin) ||
        (method === 'POST' && req.headers.origin !== site.origin) || req.headers['sec-fetch-site'] === 'cross-site') {
      throw new ApiError(403, 'Open the university on its configured local address.')
    }
    if (!['GET', 'HEAD', 'POST'].includes(method)) throw new ApiError(405, 'Unsupported HTTP method.')
    const post = method === 'POST'
    const input = post ? await body(req, path === '/api/courses' ? 3 * 1024 * 1024 : 8192) : null
    if (post && path === '/api/challenge') return auth.challenge(input)
    if (post && path === '/api/login') return auth.login(req, res, input)
    if (post && path === '/api/logout') return auth.logout(req, res)

    const address = auth.account(req)
    if (!post && path === '/api/config') return { addresses: chain.addresses, chainId: 1337 }
    if (!post && path === '/api/me') return { address }
    if (!post && path === '/api/courses') {
      const rows = db.prepare('SELECT * FROM courses WHERE published = 1 ORDER BY id').all()
      return { courses: await Promise.all(rows.map(row => view(row, address))) }
    }
    const route = /^\/api\/courses\/([1-9]\d{0,15})(?:\/(publish|progress|complete))?$/.exec(path)
    const id = Number(route?.[1])
    const row = Number.isSafeInteger(id) && lookup.get(id)
    if (!post && row?.published && !route[2]) return { course: await view(row, address, true) }
    if (!address) throw new ApiError(401, 'Sign in with your wallet first.')

    if (!post && path === '/api/drafts') {
      const rows = db.prepare('SELECT * FROM courses WHERE address = ? AND published = 0').all(address)
      return { courses: rows.map(courseFrom) }
    }
    if (!post && videos.has(path)) {
      for (const courseId of videos.get(path)) {
        const course = courseFrom(lookup.get(courseId))
        await verifyCourse(course)
        if (course.address === address || await read('enrolled', courseId, address)) {
          return streamVideo(req, res, join(mediaDir, localVideo.exec(path)[1]))
        }
      }
      throw new ApiError(403, 'Enroll to watch this lesson.')
    }
    if (post && path === '/api/courses') {
      const metadata = courseData(input)
      let draftId
      do { draftId = randomInt(1000000, 2 ** 47) } while (lookup.get(draftId))
      insert.run(draftId, address, metadata, 0)
      return { id: draftId, metadataHash: contentHash(metadata), currency: 'WJW' }
    }
    if (!post || !row || !route[2]) throw new ApiError(404, 'Course or endpoint not found.')
    if (route[2] === 'publish') {
      if (row.address !== address) throw new ApiError(403, 'Only the instructor can publish this course.')
      const course = await view(row, address, true)
      db.prepare('UPDATE courses SET published = 1 WHERE id = ?').run(id)
      return { course }
    }
    if (!row.published) throw new ApiError(404, 'Course not found.')
    const course = await view(row, address, true)
    if (!course.enrolled) throw new ApiError(403, 'Enroll before recording progress.')
    if (route[2] === 'progress') {
      const { index } = input
      if (!Number.isInteger(index) || index < 0 || index >= course.lessons.length) {
        throw new ApiError(400, 'Choose a lesson in this course.')
      }
      db.prepare('INSERT OR IGNORE INTO progress VALUES (?, ?, ?)').run(id, address, index)
      course.completed = progress.all(id, address).map(item => item.lesson)
      return { course }
    }
    if (course.completed.length !== course.lessons.length) throw new ApiError(409, 'Finish every lesson before claiming your certificate.')
    const hash = course.certificate ? null : await chain.complete(id, address)
    course.certificate = Number(await read('certificateOf', id, address))
    if (!course.certificate) throw new ApiError(503, 'Certificate not yet confirmed. Retry in a moment.')
    return { course, hash }
  }

  async function handle(req, res) {
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    try {
      const payload = await routes(req, res)
      if (!res.headersSent) {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(payload))
      }
    } catch (error) {
      if (res.headersSent) return res.destroy()
      req.resume()
      const known = error instanceof ApiError
      res.writeHead(known ? error.status : 503, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: known ? error.message : 'Could not verify the local university state. Check the server and network, then retry.' }))
    }
  }
  return { handle, close: () => db.close() }
}
