import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { writeFile, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable, Writable } from 'node:stream'
import test from 'node:test'
import { keccak256, parseEther, stringToHex, zeroAddress, zeroHash } from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { createApi } from '../server/api.mjs'
import { seeds } from '../server/seed.mjs'

const origin = 'http://127.0.0.1:5280'
const teacher = privateKeyToAccount(generatePrivateKey())
const student = privateKeyToAccount(generatePrivateKey())
const course = {
  title: 'Introduction to Solidity', description: 'A first contract', category: 'Web3', level: 'Beginner',
  instructor: 'Teacher', price: 30, cover: '/images/solidity.webp',
  lessons: [{ title: 'Hello world', minutes: 8, text: 'Private text.', video: 'https://example.org/course.mp4' }],
}

// Exercise the same request/response streams without a network listener or a running node.
async function fixture(t, seeds = []) {
  const records = new Map()
  const chain = {
    addresses: { university: zeroAddress, courseToken: '0x0000000000000000000000000000000000000001' },
    instructor: teacher.address, wjwInstructor: '0x0000000000000000000000000000000000000002',
    courseOwners: new Map(),
    async publishSeed(id, price, hash) {
      const instructor = id === 107 ? chain.wjwInstructor : chain.instructor
      records.set(id, [instructor, price, hash])
      chain.courseOwners.set(id, instructor)
    },
    grants: 0,
    async airdrop() { chain.grants++ },
    awards: 0,
    async complete() { chain.awards++; return zeroHash },
    enrolled: false,
    client: {
      async readContract({ address, functionName, args }) {
        if (functionName === 'ownerOf') {
          assert.equal(address, chain.addresses.courseToken)
          return chain.courseOwners.get(Number(args[0]))
        }
        assert.equal(address, chain.addresses.university)
        if (functionName === 'isWJW') return chain.courseOwners.has(Number(args[0]))
        if (functionName === 'courses') return records.get(Number(args[0])) ?? [zeroAddress, 0n, zeroHash]
        if (functionName === 'enrolled') return chain.enrolled && args[1] === student.address
        if (functionName === 'certificateOf') return BigInt(chain.awards)
        throw new Error('Unknown contract read')
      },
    },
  }
  const api = await createApi({ origin, chain, dbPath: ':memory:', seeds, mediaDir: tmpdir() })
  t.after(api.close)

  async function request(url, body, cookie = '', headers = {}) {
    const method = body === undefined ? 'GET' : 'POST'
    const req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]), {
      method, url, headers: { host: new URL(origin).host, origin, 'content-type': 'application/json', cookie, ...headers },
    })
    const result = { headers: {} }
    const data = []
    const res = new Writable({ write(buffer, _encoding, callback) { data.push(buffer); callback() } })
    res.setHeader = (k, v) => { result.headers[k] = v }
    res.writeHead = (status, fields) => {
      result.status = status
      res.headersSent = true
      Object.assign(result.headers, fields)
    }
    await api.handle(req, res)
    const text = Buffer.concat(data).toString()
    result.data = result.headers['Content-Type'] === 'application/json' ? JSON.parse(text) : text
    result.cookie = result.headers['Set-Cookie']?.split(';')[0]
    return result
  }
  async function signed(account) {
    const address = account.address
    const { message } = (await request('/api/challenge', { address })).data
    return { address, message, signature: await account.signMessage({ message }) }
  }
  async function signIn(account) {
    const reply = await request('/api/login', await signed(account))
    assert.equal(reply.status, 200)
    return reply.cookie
  }
  return { chain, records, request, signed, signIn }
}

test('wallet challenge enforces the origin, correct signer, expiry and atomic single-use', async t => {
  const { request, signed, signIn, chain } = await fixture(t)
  assert.equal((await request('/api/challenge', { address: student.address }, '', { origin: 'http://other.local' })).status, 403)
  assert.equal((await request('/api/challenge', { address: zeroAddress })).status, 400)
  const login = await signed(student)
  assert.match(login.message, /127\.0\.0\.1:5280/)
  assert.match(login.message, /Chain ID: 1337/)
  const wrong = await teacher.signMessage({ message: login.message })
  assert.equal((await request('/api/login', { ...login, signature: wrong })).status, 401)
  assert.equal((await request('/api/login', { ...login, message: login.message + '!' })).status, 401)
  assert.equal(chain.grants, 0)
  const replies = await Promise.all([request('/api/login', login), request('/api/login', login)])
  assert.deepEqual(replies.map(reply => reply.status).sort(), [200, 401])
  const ok = replies.find(reply => reply.status === 200)
  assert.match(ok.headers['Set-Cookie'], /HttpOnly; SameSite=Strict/)
  assert.equal((await request('/api/me', undefined, ok.cookie)).data.address, student.address)
  await request('/api/logout', {}, ok.cookie)
  assert.equal((await request('/api/me', undefined, ok.cookie)).data.address, null)
  await signIn(student)
  assert.equal(chain.grants, 1)

  const expired = await signed(student)
  const now = Date.now()
  t.mock.method(Date, 'now', () => now + 301000)
  assert.equal((await request('/api/login', expired)).status, 401)
})

test('published metadata must match the instructor, price and hash, with private drafts and paid lessons', async t => {
  const { request, signIn, records, chain } = await fixture(t)
  const owner = await signIn(teacher)
  const other = await signIn(student)
  const courses = '/api/courses'
  assert.equal((await request(courses, course)).status, 401)
  assert.equal((await request(courses, { ...course, cover: 'javascript:void(0)' }, owner)).status, 400)
  assert.equal((await request(courses, { ...course, description: 'x'.repeat(3 * 1024 * 1024) }, owner)).status, 413)
  const draft = await request(courses, { ...course, address: student.address }, owner)
  const { id, metadataHash } = draft.data
  assert.equal(draft.data.currency, 'WJW')
  assert.equal(metadataHash, keccak256(stringToHex(JSON.stringify({ ...course, currency: 'WJW' }))))
  const url = courses + '/' + id
  const [saved] = (await request('/api/drafts', undefined, owner)).data.courses
  assert.equal(saved.address, teacher.address)
  assert.equal(saved.currency, 'WJW')
  assert.deepEqual((await request('/api/drafts', undefined, other)).data.courses, [])
  assert.deepEqual((await request(courses)).data.courses, [])
  assert.equal((await request(url + '/publish', {}, other)).status, 403)
  const price = parseEther('30')
  chain.courseOwners.set(id, teacher.address)
  for (const record of [[student.address, price, metadataHash], [teacher.address, price, zeroHash], [teacher.address, 1n, metadataHash]]) {
    records.set(id, record)
    assert.equal((await request(url + '/publish', {}, owner)).status, 409)
  }
  records.set(id, [teacher.address, price, metadataHash])
  assert.equal((await request(url + '/publish', {}, owner)).status, 200)
  assert.equal((await request(url + '/publish', {}, owner)).status, 200)
  assert.equal((await request(courses)).data.courses.length, 1)
  assert.deepEqual((await request(url)).data.course.lessons, [{ title: 'Hello world', minutes: 8 }])
  assert.deepEqual((await request(url, undefined, other)).data.course.lessons, [{ title: 'Hello world', minutes: 8 }])
  assert.deepEqual((await request(url, undefined, owner)).data.course.lessons, course.lessons)
  records.set(id, [student.address, price, metadataHash])
  assert.equal((await request(url, undefined, owner)).status, 409)
})

test('WJW publication verifies currency and course token ownership', async t => {
  const { request, signIn, records, chain } = await fixture(t)
  const owner = await signIn(teacher)
  const learner = await signIn(student)
  const courses = '/api/courses'
  for (const currency of ['USDC', 'wjw', '', null, ['WJW']]) {
    assert.equal((await request(courses, { ...course, currency }, owner)).status, 400)
  }
  assert.deepEqual((await request('/api/drafts', undefined, owner)).data.courses, [])
  const wjw = { ...course, currency: 'WJW' }
  const { id, metadataHash } = (await request(courses, wjw, owner)).data
  assert.equal(metadataHash, keccak256(stringToHex(JSON.stringify(wjw))))
  const url = courses + '/' + id
  const publish = () => request(url + '/publish', {}, owner)
  records.set(id, [teacher.address, parseEther('30'), metadataHash])
  assert.equal((await publish()).status, 409)
  chain.courseOwners.set(id, student.address)
  assert.equal((await publish()).status, 409)
  assert.deepEqual((await request(courses)).data.courses, [])
  chain.courseOwners.set(id, teacher.address)
  assert.equal((await request(url + '/publish', {}, learner)).status, 403)
  assert.equal((await publish()).data.course.currency, 'WJW')
  assert.equal((await request(courses)).data.courses[0].currency, 'WJW')
  assert.equal((await request(url, undefined, learner)).data.course.lessons[0].text, undefined)
  chain.enrolled = true
  assert.deepEqual((await request(url, undefined, learner)).data.course.lessons, course.lessons)
  assert.equal((await request(url + '/progress', { index: 0 }, learner)).status, 200)
  assert.equal((await request(url + '/complete', {}, learner)).data.course.certificate, 1)
})

test('all seeds use WJW and only the workshop has a dedicated instructor', async t => {
  const { chain, request } = await fixture(t, seeds)
  const { courses } = (await request('/api/courses')).data
  assert.deepEqual(courses.map(c => c.id), [101, 102, 103, 104, 105, 106, 107])
  for (const { id, currency, address } of courses) {
    const instructor = id === 107 ? chain.wjwInstructor : chain.instructor
    assert.equal(currency, 'WJW')
    assert.equal(address, instructor)
    assert.equal(chain.courseOwners.get(id), instructor)
    assert.equal((await request('/api/courses/' + id)).data.course.currency, 'WJW')
  }
})

test('course progress, video ranges and a single completion reward require verified enrollment', async t => {
  const file = 'lesson-' + randomUUID() + '.mp4'
  const video = '/api/media/' + file
  const filePath = join(tmpdir(), file)
  await writeFile(filePath, '0123456789', { flag: 'wx' })
  t.after(() => unlink(filePath))
  const seed = { ...course, id: 1, lessons: [{ title: 'Video', minutes: 10, video }, { title: 'Text', minutes: 5, text: 'Private.' }] }
  const { request, signIn, chain } = await fixture(t, [seed])
  const learner = await signIn(student)
  const progress = index => request('/api/courses/1/progress', { index }, learner)
  const complete = () => request('/api/courses/1/complete', {}, learner)
  assert.equal((await request(video)).status, 401)
  assert.equal((await request(video, undefined, learner)).status, 403)
  assert.equal((await progress(0)).status, 403)
  assert.equal((await complete()).status, 403)
  chain.enrolled = true
  const part = await request(video, undefined, learner, { range: 'bytes=3-6' })
  assert.equal(part.status, 206)
  assert.equal(part.headers['Content-Range'], 'bytes 3-6/10')
  assert.equal(part.data, '3456')
  assert.equal((await request(video, undefined, learner, { range: 'bytes=-2' })).data, '89')
  assert.equal((await request(video, undefined, learner, { range: 'bytes=50-' })).status, 416)
  assert.equal((await progress(2)).status, 400)
  assert.deepEqual((await progress(0)).data.course.completed, [0])
  assert.deepEqual((await progress(0)).data.course.completed, [0])
  assert.equal((await complete()).status, 409)
  assert.equal(chain.awards, 0)
  assert.deepEqual((await progress(1)).data.course.completed, [0, 1])
  const result = await complete()
  assert.equal(result.data.course.certificate, 1)
  assert.equal(result.data.hash, zeroHash)
  assert.equal((await complete()).data.hash, null)
  assert.equal(chain.awards, 1)
  chain.enrolled = false
  assert.equal((await complete()).status, 403)
})
