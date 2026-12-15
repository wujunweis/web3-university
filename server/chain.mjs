import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import {
  createPublicClient, createWalletClient, defineChain, getAddress, http, numberToHex, parseEther,
} from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'

const require = createRequire(import.meta.url)
const source = name => ({ content: readFileSync(new URL('../contracts/' + name, import.meta.url), 'utf8') })

async function compile() {
  const { default: solc } = await import('solc')
  const output = JSON.parse(solc.compile(JSON.stringify({
    language: 'Solidity',
    sources: {
      'University.sol': source('University.sol'),
      'Tokens.sol': source('Tokens.sol'),
      'ExchangePool.sol': source('ExchangePool.sol'),
    },
    settings: {
      optimizer: { enabled: true, runs: 200 },
      outputSelection: { 'University.sol': { University: ['abi', 'evm.bytecode.object'] } },
    },
  }), {
    import(name) {
      if (!name.startsWith('@openzeppelin/contracts/')) return { error: 'Unsupported Solidity import' }
      return { contents: readFileSync(require.resolve(name), 'utf8') }
    },
  }))
  const errors = output.errors?.filter(item => item.severity === 'error')
  if (errors?.length) throw new Error(errors.map(item => item.formattedMessage).join('\n'))
  return output.contracts['University.sol'].University
}

// Called once for the dedicated, disposable Anvil child started by this project.
export async function createChain(rpcUrl) {
  const endpoint = new URL(rpcUrl)
  if (endpoint.protocol !== 'http:' || !['127.0.0.1', '[::1]', 'localhost'].includes(endpoint.hostname) ||
      endpoint.username || endpoint.password || endpoint.pathname !== '/' || endpoint.search || endpoint.hash) {
    throw new Error('A loopback Anvil endpoint is required.')
  }
  const chain = defineChain({
    id: 1337, name: 'University Local',
    nativeCurrency: { name: 'Test Ether', symbol: 'ETH', decimals: 18 },
    rpcUrls: { default: { http: [endpoint.href] } }, testnet: true,
  })
  const transport = http(endpoint.href, { retryCount: 0, timeout: 5000, fetchOptions: { redirect: 'error' } })
  const client = createPublicClient({ chain, transport, pollingInterval: 100, cacheTime: 0 })
  const version = await client.request({ method: 'web3_clientVersion' })
  if (!version.startsWith('anvil/') || await client.getChainId() !== chain.id) {
    throw new Error('Expected University Anvil on chain 1337.')
  }
  const accounts = await client.request({ method: 'eth_accounts' })
  if (!accounts[1]) throw new Error('Anvil must supply at least two local accounts.')
  const instructor = getAddress(accounts[1])
  const { abi, evm } = await compile()

  // Never assign the server's privileges to an unlocked Anvil account.
  const authority = privateKeyToAccount(generatePrivateKey())
  const wjwInstructor = privateKeyToAccount(generatePrivateKey())
  const wallet = createWalletClient({ account: authority, chain, transport })
  await client.request({
    method: 'anvil_setBalance', params: [authority.address, numberToHex(parseEther('10000'))],
  })
  await client.request({
    method: 'anvil_setBalance', params: [wjwInstructor.address, numberToHex(parseEther('1'))],
  })

  async function confirmed(hash) {
    const receipt = await client.waitForTransactionReceipt({ hash, timeout: 15_000 })
    if (receipt.status !== 'success') throw new Error('Local transaction reverted: ' + hash)
    return receipt
  }

  const deployment = await confirmed(await wallet.deployContract({ abi, bytecode: '0x' + evm.bytecode.object }))
  const university = deployment.contractAddress
  if (!university) throw new Error('Missing university contract address.')
  const contract = { address: university, abi }
  const read = (functionName, ...args) => client.readContract({ ...contract, functionName, args })
  const [usdc, yd, pool, certificate, wjw, courseToken] = await Promise.all(
    ['usdc', 'yd', 'pool', 'certificate', 'wjw', 'courseToken'].map(name => read(name)),
  )

  // Serialize duplicate checks and writes for the shared server nonce.
  let queue = Promise.resolve()
  function enqueue(operation) {
    const result = queue.then(operation)
    queue = result.catch(() => {})
    return result
  }

  async function send(functionName, args, options = {}) {
    const hash = await wallet.writeContract({ ...contract, functionName, args, ...options })
    await confirmed(hash)
    return hash
  }

  return {
    addresses: { usdc, yd, pool, university, certificate, wjw, courseToken },
    client,
    instructor,
    wjwInstructor: wjwInstructor.address,
    publishSeed(id, price, metadataHash, currency = 'YD') {
      const args = [BigInt(id), price, metadataHash]
      if (currency === 'WJW') return enqueue(() => send('publishWJW', args, { account: wjwInstructor }))
      if (currency === 'YD') return enqueue(() => send('publish', args, { account: instructor }))
      throw new Error('Unsupported course currency.')
    },
    airdrop(address) {
      return enqueue(async () => {
        if (await read('starterClaimed', address)) return null
        return send('airdrop', [address], { value: parseEther('1') })
      })
    },
    complete(id, address) {
      return enqueue(async () => {
        const args = [BigInt(id), address]
        if (await read('certificateOf', ...args)) return null
        return send('complete', args)
      })
    },
  }
}
