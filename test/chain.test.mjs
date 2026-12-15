import { strict as assert } from 'node:assert'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import test from 'node:test'
import { createWalletClient, http, isHash, keccak256, parseAbi, parseEther, parseEventLogs, stringToHex, zeroHash } from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { createApi } from '../server/api.mjs'
import { createChain } from '../server/chain.mjs'
import { contentHash, courseData } from '../server/course-data.mjs'
import { seeds } from '../server/seed.mjs'

async function isolatedNode(t, chainId) {
  const child = spawn(process.execPath, [
    'node_modules/@foundry-rs/anvil/bin.mjs', '--host', '127.0.0.1', '--port', '0',
    '--accounts', '2', '--chain-id', String(chainId),
  ], { env: { PATH: process.env.PATH, NO_COLOR: '1' }, timeout: 60_000 })
  t.after(() => child.kill())
  for await (const line of createInterface({ input: child.stdout })) {
    const port = line.match(/Listening on 127\.0\.0\.1:(\d+)/)?.[1]
    if (port) return 'http://127.0.0.1:' + port
  }
  throw new Error('Isolated Anvil did not start.')
}

const abi = parseAbi([
  'function airdrop(address learner) payable',
  'function complete(uint256 id,address learner)',
  'function buy(uint256 id)',
  'function publishWJW(uint256 id,uint256 price,bytes32 metadataHash)',
  'function isWJW(uint256 id) view returns (bool)',
  'function mintWJW(uint256 usdcAmount)',
  'function redeemWJW(uint256 wjwAmount)',
  'function buyWithUSDC(uint256 id)',
  'function totalSupply() view returns (uint256)',
  'function burn(address account,uint256 amount)',
  'function issue(address instructor,uint256 id)',
  'event WJWPayment(uint256 indexed id,address indexed learner,address indexed instructor,uint256 usdcAmount,uint256 wjwAmount)',
  'event WJWMinted(address indexed account,uint256 usdcAmount,uint256 wjwAmount)',
  'event WJWRedeemed(address indexed account,uint256 usdcAmount,uint256 wjwAmount)',
  'event Purchased(uint256 indexed id,address indexed learner,address indexed instructor,uint256 price)',
  'function courses(uint256 id) view returns (address instructor,uint256 price,bytes32 metadataHash)',
  'function enrolled(uint256 id,address learner) view returns (bool)',
  'function certificateOf(uint256 id,address learner) view returns (uint256)',
  'function publishedRewardClaimed(address instructor) view returns (bool)',
  'function mint(address account,uint256 amount)',
  'function approve(address spender,uint256 amount) returns (bool)',
  'function balanceOf(address account) view returns (uint256)',
  'function ownerOf(uint256 id) view returns (address)',
  'function tokenURI(uint256 id) view returns (string)',
  'function transferFrom(address from,address to,uint256 id)',
])

test('refuses remote or incorrect-chain RPC before deploying', async t => {
  await assert.rejects(createChain('https://example.org'), /loopback/)
  await assert.rejects(createChain(await isolatedNode(t, 31337)), /chain 1337/)
})

test('starter, first publication and completion each fund one redeemable WJW reward', async t => {
  const url = await isolatedNode(t, 1337)
  const campus = await createChain(url)
  const { client, instructor, addresses } = campus
  assert.deepEqual(Object.keys(addresses).sort(), ['certificate', 'courseToken', 'university', 'usdc', 'wjw'])
  const { usdc, wjw, courseToken, university, certificate } = addresses
  const learner = privateKeyToAccount(generatePrivateKey())
  const who = learner.address
  const wallet = createWalletClient({ chain: client.chain, account: learner, transport: http(url) })
  const read = (address, functionName, ...args) => client.readContract({ address, abi, functionName, args })
  const simulate = (address, functionName, ...args) =>
    client.simulateContract({ account: learner, address, abi, functionName, args })
  async function send(address, functionName, ...args) {
    const { request } = await simulate(address, functionName, ...args)
    const hash = await wallet.writeContract(request)
    const receipt = await client.waitForTransactionReceipt({ hash, timeout: 5000 })
    assert.equal(receipt.status, 'success')
  }
  const hash = keccak256(stringToHex('Course material'))
  const tuition = parseEther('25')
  const balance = (token, owner = who) => read(token, 'balanceOf', owner)
  async function checkBacking(units) {
    assert.equal(await balance(usdc, university), units)
    assert.equal(await read(wjw, 'totalSupply'), units * 10n ** 13n)
  }

  await checkBacking(0n)
  const [grant, duplicate] = await Promise.all([campus.airdrop(who), campus.airdrop(who)])
  assert.ok(isHash(grant))
  assert.equal(duplicate, null)
  assert.equal(await client.getBalance({ address: who }), parseEther('1'))
  assert.equal(await balance(usdc), 100_000_000n)
  assert.equal(await balance(wjw), parseEther('5'))
  await checkBacking(500_000n)
  await assert.rejects(simulate(university, 'airdrop', who), /Server authorization required/)
  await assert.rejects(simulate(wjw, 'mint', who, tuition), /Only the university/)
  await assert.rejects(simulate(usdc, 'mint', who, 1n), /Only the university/)

  assert.ok(isHash(await campus.publishSeed(1, tuition, hash)))
  await checkBacking(700_000n)
  await campus.publishSeed(2, tuition, hash)
  await checkBacking(700_000n)
  assert.deepEqual(await read(university, 'courses', 1n), [instructor, tuition, hash])
  assert.equal(await balance(wjw, instructor), parseEther('2'))
  assert.equal(await read(courseToken, 'ownerOf', 1n), instructor)
  assert.equal(await read(courseToken, 'ownerOf', 2n), instructor)
  assert.equal(await read(university, 'publishedRewardClaimed', instructor), true)
  await assert.rejects(simulate(university, 'publishWJW', 1n, tuition, hash), /Course ID taken/)
  await assert.rejects(simulate(university, 'publishWJW', 3n, tuition, zeroHash), /Invalid course/)
  await assert.rejects(simulate(university, 'buy', 999n), /Unknown course/)
  await assert.rejects(campus.complete(1, who))
  await assert.rejects(simulate(university, 'buy', 1n))
  assert.equal(await read(university, 'enrolled', 1n, who), false)

  await send(usdc, 'approve', university, 3_000_000n)
  await send(university, 'mintWJW', 3_000_000n)
  assert.equal(await balance(wjw), parseEther('35'))
  await checkBacking(3_700_000n)
  await send(university, 'redeemWJW', parseEther('10'))
  assert.equal(await balance(usdc), 98_000_000n)
  assert.equal(await balance(wjw), tuition)
  await checkBacking(2_700_000n)

  await send(wjw, 'approve', university, tuition)
  await send(university, 'buy', 1n)
  assert.equal(await balance(wjw), 0n)
  assert.equal(await balance(wjw, instructor), parseEther('27'))
  await checkBacking(2_700_000n)
  assert.equal(await read(university, 'enrolled', 1n, who), true)
  await assert.rejects(simulate(university, 'buy', 1n), /Already enrolled/)
  await assert.rejects(simulate(university, 'complete', 1n, who), /Server authorization required/)

  const results = await Promise.all([campus.complete(1, who), campus.complete(1, who)])
  assert.ok(isHash(results[0]))
  assert.equal(results[1], null)
  assert.equal(await balance(wjw), parseEther('5'))
  await checkBacking(3_200_000n)
  const token = await read(university, 'certificateOf', 1n, who)
  assert.equal(token, 1n)
  assert.equal(await read(certificate, 'ownerOf', token), who)
  const uri = await read(certificate, 'tokenURI', token)
  const metadata = JSON.parse(Buffer.from(uri.split(',')[1], 'base64').toString())
  assert.equal(metadata.attributes[0].value, '1')
  await assert.rejects(simulate(certificate, 'transferFrom', who, instructor, token), /cannot be transferred/)
  await send(university, 'publishWJW', 3n, tuition, hash)
  await send(university, 'publishWJW', 4n, tuition, hash)
  assert.equal(await read(courseToken, 'ownerOf', 3n), who)
  assert.equal(await read(courseToken, 'ownerOf', 4n), who)
  assert.equal(await balance(wjw), parseEther('7'))
  await checkBacking(3_400_000n)
  await assert.rejects(simulate(university, 'buy', 3n), /your course/)
  await send(university, 'redeemWJW', parseEther('7'))
  assert.equal(await balance(wjw), 0n)
  assert.equal(await balance(usdc), 98_700_000n)
  await checkBacking(2_700_000n)
})

test('WJW course ownership, exact USDC backing and atomic instructor tuition', async t => {
  const url = await isolatedNode(t, 1337)
  const campus = await createChain(url)
  const { client, wjwInstructor: teacher } = campus
  const { usdc, university, wjw, courseToken, certificate } = campus.addresses
  const account = privateKeyToAccount(generatePrivateKey())
  const student = account.address
  const wallet = createWalletClient({ account, chain: client.chain, transport: http(url) })
  const read = (address, functionName, ...args) => client.readContract({ address, abi, functionName, args })
  const balance = (token, owner = student) => read(token, 'balanceOf', owner)
  const simulate = (address, functionName, ...args) =>
    client.simulateContract({ account, address, abi, functionName, args })
  async function send(address, functionName, ...args) {
    const { request } = await simulate(address, functionName, ...args)
    const hash = await wallet.writeContract(request)
    const { logs, status } = await client.waitForTransactionReceipt({ hash, timeout: 5000 })
    assert.equal(status, 'success')
    return parseEventLogs({ abi, logs })
  }
  async function checkBacking(units) {
    assert.equal(await balance(usdc, university), units)
    assert.equal(await read(wjw, 'totalSupply'), units * 10n ** 13n)
  }

  const api = await createApi({ chain: campus, dbPath: ':memory:', origin: 'http://127.0.0.1:5280', seeds })
  t.after(api.close)
  assert.notEqual(teacher, campus.instructor)
  for (const seed of seeds) {
    const owner = seed.id === 107 ? teacher : campus.instructor
    const courseId = BigInt(seed.id)
    assert.equal(await read(university, 'isWJW', courseId), true)
    assert.deepEqual(await read(university, 'courses', courseId),
      [owner, parseEther(String(seed.price)), contentHash(courseData(seed, true))])
    assert.equal(await read(courseToken, 'ownerOf', courseId), owner)
  }
  assert.equal(await read(university, 'isWJW', 108n), false)
  assert.equal(await balance(wjw, teacher), parseEther('2'))
  assert.equal(await balance(wjw, campus.instructor), parseEther('2'))
  await checkBacking(400_000n)

  const price = parseEther('20')
  const hash = keccak256(stringToHex('WJW course'))
  const id = 107n
  await campus.airdrop(student)
  await checkBacking(900_000n)
  await assert.rejects(simulate(courseToken, 'issue', student, 101n), /Only the university/)
  await assert.rejects(simulate(wjw, 'mint', student, price), /Only the university/)
  await assert.rejects(simulate(wjw, 'burn', teacher, price), /Only the university/)
  await assert.rejects(simulate(university, 'publishWJW', 101n, price, hash), /Course ID taken/)
  await assert.rejects(simulate(university, 'publishWJW', 108n, price + 1n, hash), /five WJW decimals/)
  await assert.rejects(simulate(university, 'buyWithUSDC', 108n), /Unknown course/)
  await assert.rejects(simulate(university, 'buyWithUSDC', id))
  assert.equal(await read(university, 'enrolled', id, student), false)
  await checkBacking(900_000n)

  await send(usdc, 'approve', university, 2_000_000n)
  const checkout = await send(university, 'buyWithUSDC', id)
  const parties = { id, learner: student, instructor: teacher }
  assert.deepEqual(checkout.map(e => e.eventName), ['WJWPayment', 'Purchased'])
  assert.deepEqual(checkout[0].args, { ...parties, usdcAmount: 2_000_000n, wjwAmount: price })
  assert.deepEqual(checkout[1].args, { ...parties, price })
  assert.equal(await balance(usdc), 98_000_000n)
  assert.equal(await balance(wjw), parseEther('5'))
  assert.equal(await balance(wjw, teacher), parseEther('22'))
  assert.equal(await read(university, 'enrolled', id, student), true)
  await checkBacking(2_900_000n)
  await assert.rejects(simulate(university, 'buyWithUSDC', id), /Already enrolled/)
  await assert.rejects(simulate(university, 'buy', id), /Already enrolled/)
  await campus.complete(id, student)
  assert.equal(await read(certificate, 'ownerOf', 1n), student)
  assert.equal(await read(courseToken, 'ownerOf', id), teacher)
  assert.equal(await balance(wjw), parseEther('10'))
  await checkBacking(3_400_000n)

  const unit = parseEther('0.00001')
  await assert.rejects(simulate(university, 'mintWJW', 0n), /positive amount/)
  await send(usdc, 'approve', university, 2_000_001n)
  const [mint] = await send(university, 'mintWJW', 2_000_001n)
  assert.equal(mint.eventName, 'WJWMinted')
  assert.deepEqual(mint.args, { account: student, usdcAmount: 2_000_001n, wjwAmount: price + unit })
  await checkBacking(5_400_001n)
  await assert.rejects(simulate(university, 'redeemWJW', 1n), /five WJW decimals/)
  await assert.rejects(simulate(university, 'redeemWJW', price * 2n))
  const [burn] = await send(university, 'redeemWJW', unit)
  assert.equal(burn.eventName, 'WJWRedeemed')
  assert.deepEqual(burn.args, { account: student, usdcAmount: 1n, wjwAmount: unit })
  assert.equal(await balance(usdc), 96_000_000n)
  assert.equal(await balance(wjw), parseEther('30'))
  await checkBacking(5_400_000n)
  await send(wjw, 'approve', university, price)
  await assert.rejects(simulate(university, 'buy', 101n))
  await send(wjw, 'approve', university, parseEther('25'))
  await send(university, 'buy', 101n)
  assert.equal(await balance(wjw), parseEther('5'))
  assert.equal(await balance(wjw, campus.instructor), parseEther('27'))
  assert.equal(await read(university, 'enrolled', 101n, student), true)
  await checkBacking(5_400_000n)
  await send(university, 'redeemWJW', parseEther('5'))
  assert.equal(await balance(wjw), 0n)
  assert.equal(await balance(usdc), 96_500_000n)
  await checkBacking(4_900_000n)
  await send(university, 'publishWJW', 109n, price, hash)
  assert.equal(await balance(wjw), parseEther('2'))
  await checkBacking(5_100_000n)
  await assert.rejects(simulate(courseToken, 'transferFrom', student, teacher, 109n), /cannot be transferred/)
  await assert.rejects(simulate(university, 'buyWithUSDC', 109n), /your course/)
})
