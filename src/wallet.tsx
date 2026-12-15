import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { type PropsWithChildren, useEffect, useRef, useState } from 'react'
import {
  type Account, type Address, type Hex, type Transport, type WalletClient, type EIP1193Provider,
  BaseError, UnauthorizedProviderError,
  createPublicClient, createWalletClient, defineChain, encodeFunctionData, erc20Abi,
  formatUnits, http, isAddressEqual, parseAbi, parseUnits,
} from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { getBlock } from 'viem/actions'
import { parseSiweMessage, validateSiweMessage } from 'viem/siwe'
import { createConfig, WagmiProvider } from 'wagmi'
import {
  connect, disconnect, getConnection, getWalletClient, reconnect, switchChain, watchConnection,
} from 'wagmi/actions'
import { injected } from 'wagmi/connectors/injected'
import { api, setWalletAddress } from './api'

const rpc = new URL(import.meta.env.VITE_CAMPUS_RPC ?? 'http://127.0.0.1:8546')
if (rpc.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(rpc.hostname)
    || rpc.username || rpc.password || rpc.pathname !== '/' || rpc.search || rpc.hash) {
  throw new Error('VITE_CAMPUS_RPC must point to a loopback Anvil node.')
}
const chain = defineChain({
  id: 1337, name: 'University Local', testnet: true,
  nativeCurrency: { name: 'Test Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: [rpc.href] } },
})
const transport = http(rpc.href, { retryCount: 0, timeout: 5000, fetchOptions: { redirect: 'error' } })
const node = createPublicClient({ chain, transport, cacheTime: 0, pollingInterval: 250 })
const config = createConfig({
  chains: [chain], transports: { [chain.id]: transport },
  connectors: [injected({ target: 'metaMask' })], storage: null,
})
const queries = new QueryClient()

export function WalletProvider({ children }: PropsWithChildren) {
  return (
    <WagmiProvider config={config} reconnectOnMount={false}>
      <QueryClientProvider client={queries}>{children}</QueryClientProvider>
    </WagmiProvider>
  )
}

const abi = parseAbi([
  'function buyYD(uint256 usdcAmount)',
  'function sellYD(uint256 ydAmount)',
  'function publish(uint256 id, uint256 price, bytes32 metadataHash)',
  'function publishWJW(uint256 id, uint256 price, bytes32 metadataHash)',
  'function isWJW(uint256 id) view returns (bool)',
  'function mintWJW(uint256 usdcAmount)',
  'function redeemWJW(uint256 wjwAmount)',
  'function courses(uint256 id) view returns (address instructor, uint256 price, bytes32 metadataHash)',
  'function buy(uint256 id)',
  'function buyWithUSDC(uint256 id)',
])
export type Addresses = Record<'usdc' | 'yd' | 'pool' | 'university' | 'certificate', Address>
  & Partial<Record<'wjw' | 'courseToken', Address>>
// 1 test USDC (6 decimals) backs 10 WJW (18 decimals).
export const WJW_PER_USDC_UNIT = 10n ** 13n
type Signer = WalletClient<Transport, typeof chain, Account>
type Session = { signer: Signer; addresses: Addresses }
const empty = { yd: '0', wjw: '0', usdc: '0', eth: '0' }
const me = () => api<{ address: Address | null }>('/api/me')
const logout = () => api<void>('/api/logout', {})
const wrongNode = `Select University Local in MetaMask (chain 1337, ${rpc.href}).`

async function injectedSigner(mode: 'restore' | 'connect' | 'renew'): Promise<Signer> {
  // MetaMask can announce the same account through EIP-6963 and window.ethereum.
  const selected = getConnection(config).connector
  const connector = selected && ['io.metamask', 'metaMask'].includes(selected.id)
    ? selected
    : config.connectors.find(c => c.id === 'io.metamask') ?? config.connectors[0]
  const provider = await connector.getProvider() as EIP1193Provider | undefined
  if (!provider) throw new Error('Install MetaMask or use a demo wallet.')
  if (mode === 'renew') {
    // Only a user-initiated retry may open the account permission picker.
    await provider.request({ method: 'wallet_requestPermissions', params: [{ eth_accounts: {} }] })
  }
  if (mode === 'renew' || selected?.uid !== connector.uid) {
    // Reuse existing permission without asking MetaMask to select accounts again.
    await reconnect(config, { connectors: [connector] })
    if (mode === 'connect' && getConnection(config).connector?.uid !== connector.uid) {
      await connect(config, { connector })
    }
  }
  if (mode !== 'restore' && getConnection(config).chainId !== chain.id) {
    await switchChain(config, { chainId: chain.id })
  }
  const current = getConnection(config)
  if (current.status !== 'connected' || current.chainId !== chain.id || current.connector.uid !== connector.uid) {
    throw new Error(wrongNode)
  }
  return getWalletClient(config, { connector, account: current.address, chainId: chain.id })
}

async function verifySigner(signer: Signer) {
  if (await node.getChainId() !== chain.id) throw new Error('The campus RPC is not on chain 1337.')
  if (signer.account.type === 'local') return
  // Multiple local Anvil instances can have the same chain ID and different deployments.
  const block = await node.getBlock()
  const [chainId, accounts, peer] = await Promise.all([
    signer.getChainId(), signer.getAddresses(),
    getBlock(signer, { blockNumber: block.number }).catch(() => null),
  ])
  if (chainId !== chain.id || !peer || peer.hash !== block.hash) throw new Error(wrongNode)
  if (!accounts[0] || !isAddressEqual(accounts[0], signer.account.address)) {
    throw new Error('The selected MetaMask account changed. Sign in again.')
  }
}

async function campus(signer: Signer): Promise<Session> {
  const { addresses, chainId } = await api<{ addresses: Addresses; chainId: number }>('/api/config')
  if (chainId !== chain.id || !await node.getCode({ address: addresses.university })) {
    throw new Error('The local RPC does not match the campus deployment.')
  }
  await verifySigner(signer)
  return { signer, addresses }
}

async function readBalances({ signer, addresses }: Session) {
  const address = signer.account.address
  const token = (contract: Address) => node.readContract({
    address: contract, abi: erc20Abi, functionName: 'balanceOf', args: [address],
  })
  const [yd, wjw, usdc, eth] = await Promise.all([
    token(addresses.yd), addresses.wjw ? token(addresses.wjw) : 0n, token(addresses.usdc), node.getBalance({ address }),
  ])
  return { yd: formatUnits(yd, 18), wjw: formatUnits(wjw, 18), usdc: formatUnits(usdc, 6), eth: formatUnits(eth, 18) }
}

export async function poolReserves({usdc, yd, pool}: Addresses) {
  const balance = (address: Address) => node.readContract({
    address, abi: erc20Abi, functionName: 'balanceOf', args: [pool],
  })
  const [cash, tokens] = await Promise.all([balance(usdc),balance(yd)])
  return { usdc: formatUnits(cash, 6), yd: formatUnits(tokens, 18) }
}

// Reading from genesis is inexpensive on the dedicated, short-lived classroom chain.
export async function recentTransfers(contracts: Addresses, holder: Address) {
  const transactions = await Promise.all((['yd','usdc','wjw'] as const).flatMap(token =>
    (['from','to'] as const).map(async direction => {
      if (!contracts[token]) return []
      const logs = await node.getContractEvents({
        address: contracts[token], abi: erc20Abi, eventName: 'Transfer', strict: true,
        args: { [direction]: holder }, fromBlock: 0n, toBlock: 'latest',
      })
      return logs.map(log => ({
        block: Number(log.blockNumber), index: log.logIndex, hash: log.transactionHash,
        amount: (direction === 'to' ? '+' : '−') + formatUnits(log.args.value, token === 'usdc' ? 6 : 18)
          + ' ' + token.toUpperCase(),
      }))
    })
  ))
  return transactions.flat().sort((a,b) => b.block - a.block || b.index - a.index).slice(0,8)
}

function swapUnits(direction: 'buy' | 'sell', value: string) {
  const decimals = direction === 'buy' ? 6 : 5
  const text = value.trim()
  if (!/^\d*\.?\d+$/.test(text) || (text.split('.')[1]?.replace(/0+$/, '').length ?? 0) > decimals) {
    throw new Error(`Enter a positive amount with up to ${decimals} decimal places.`)
  }
  const amount = parseUnits(text, direction === 'buy' ? 6 : 18)
  if (amount <= 0n) throw new Error('Enter an amount greater than zero.')
  return amount
}

export function useWallet() {
  const active = useRef<Session | null>(null)
  const pending = useRef(true)
  const [ending, setEnding] = useState(false)
  const [needsPermission, setNeedsPermission] = useState(false)
  const [busy, setBusy] = useState('Checking wallet…')
  const [balances, setBalances] = useState(empty)
  const [wallet, setWallet] = useState<{ address: Address; demo: boolean }>()

  function clear() {
    active.current = null
    setWalletAddress(undefined)
    setWallet(undefined)
    setBalances(empty)
  }

  async function refresh() {
    const session = active.current
    if (!session) return
    const next = await readBalances(session)
    if (active.current === session) setBalances(next)
  }

  async function activate(session: Session) {
    const next = await readBalances(session)
    await verifySigner(session.signer)
    active.current = session
    setBalances(next)
    const { address, type } = session.signer.account
    setWalletAddress(address)
    setWallet({ address, demo: type === 'local' })
  }

  useEffect(() => {
    let mounted = true
    const stop = watchConnection(config, {
      onChange(current) {
        const account = active.current?.signer.account
        if (account?.type !== 'json-rpc') return
        if (current.chainId === chain.id && current.address && isAddressEqual(account.address, current.address)) return
        setEnding(true)
        clear()
        void logout().catch(() => {}).finally(() => setEnding(false))
      },
    })
    async function restore() {
      const saved = await me()
      if (!mounted || !saved.address) return
      const signer = await injectedSigner('restore')
      if (!isAddressEqual(saved.address, signer.account.address)) return
      const session = await campus(signer)
      if (mounted) await activate(session)
    }
    async function syncWallet() {
      const session = active.current
      if (!session) return
      const saved = await me()
      if (!mounted || active.current !== session) return
      if (!saved.address || !isAddressEqual(saved.address, session.signer.account.address)) {
        clear()
        return
      }
      await refresh()
    }
    const onFocus = () => { void syncWallet().catch(() => {}) }
    window.addEventListener('focus', onFocus)
    // Restoration never asks for a signature. A demo signer only lives in this tab's memory.
    void restore().catch(() => { if (mounted) clear() }).finally(() => {
      if (mounted) {
        pending.current = false
        setBusy('')
      }
    })
    return () => { mounted = false; stop(); window.removeEventListener('focus', onFocus) }
  }, [])

  async function run<T>(status: string, work: () => Promise<T>): Promise<T> {
    if (pending.current || ending) throw new Error('Wait for the pending wallet request.')
    pending.current = true
    setBusy(status)
    try {
      return await work()
    } finally {
      pending.current = false
      setBusy('')
    }
  }

  function login(kind: 'metamask' | 'demo') {
    return run('Connecting wallet…', async () => {
      if (active.current) throw new Error('Disconnect your current wallet first.')
      const signer = kind === 'demo'
        ? createWalletClient({ chain, transport, account: privateKeyToAccount(generatePrivateKey()) })
        : await injectedSigner(needsPermission ? 'renew' : 'connect')
      const session = await campus(signer)
      const address = signer.account.address
      const { message } = await api<{ message: string }>('/api/challenge', { address })
      const challenge = parseSiweMessage(message)
      if (!challenge.nonce || challenge.uri !== location.origin || !validateSiweMessage({
        message: challenge, address, chainId: chain.id, domain: location.host, scheme: location.protocol.slice(0, -1),
      })) throw new Error('Invalid sign-in message. Request a fresh challenge.')
      setBusy('Signing in…')
      const signature = await signer.signMessage({ message })
      setNeedsPermission(false)
      await verifySigner(signer)
      try {
        const saved = await api<{ address: Address }>('/api/login', { address, message, signature })
        if (!isAddressEqual(saved.address, address)) throw new Error('The login address changed.')
        await activate(session)
      } catch (error) {
        await logout()
        throw error
      }
    }).catch((error: unknown) => {
      if (kind !== 'metamask') throw error
      const unauthorized = (e: unknown) => !!e && typeof e === 'object' &&
        'code' in e && e.code === UnauthorizedProviderError.code
      if (unauthorized(error) || (error instanceof BaseError && error.walk(unauthorized))) {
        setNeedsPermission(true)
        throw new Error('MetaMask blocked sign-in. Reconnect and allow your account and University Local for ' + location.host + '. Then sign the new login message. No ETH is required.')
      }
      throw error
    })
  }

  function signOut() {
    return run('Disconnecting…', async () => {
      const injected = active.current?.signer.account.type === 'json-rpc'
      clear()
      await Promise.all([logout(), injected && disconnect(config)])
    })
  }

  function transact(
    status: string,
    prepare: (addresses: Addresses) => Promise<{
      to: Address; data: Hex; payment?: { token: Address; amount: bigint }
    }>,
  ) {
    return run('Checking transaction…', async () => {
      const session = active.current
      if (!session) throw new Error('Connect your wallet first.')
      const { signer, addresses } = session
      const account = signer.account.address
      const { to, data, payment } = await prepare(addresses)

      async function send(target: Address, input: Hex, label: string) {
        const { address: saved } = await me()
        if (!saved || !isAddressEqual(saved, account)) {
          clear()
          throw new Error('Your session changed. Sign in again.')
        }
        if (!await node.getCode({ address: target })) throw new Error('Campus restarted. Sign in again.')
        await node.call({ account, to: target, data: input })
        await verifySigner(signer)
        if (active.current !== session) throw new Error('Your wallet changed. Sign in again.')
        setBusy(label)
        const hash = await signer.sendTransaction({ to: target, data: input })
        setBusy('Waiting for confirmation…')
        let replaced = false
        const receipt = await node.waitForTransactionReceipt({
          hash, timeout: 30_000,
          onReplaced: ({ reason }) => { replaced = reason !== 'repriced' },
        })
        if (replaced) throw new Error('The original transaction was cancelled or replaced.')
        if (receipt.status !== 'success') throw new Error('The transaction reverted.')
        return receipt.transactionHash
      }

      if (payment) {
        const { token, amount } = payment
        const contract = { address: token, abi: erc20Abi }
        const [balance, allowance] = await Promise.all([
          node.readContract({ ...contract, functionName: 'balanceOf', args: [account] }),
          node.readContract({ ...contract, functionName: 'allowance', args: [account, to] }),
        ])
        const symbol = token === addresses.yd ? 'YD' : token === addresses.wjw ? 'WJW' : 'USDC'
        if (balance < amount) throw new Error(`Insufficient ${symbol} balance.`)
        if (allowance < amount) {
          await send(token, encodeFunctionData({
            abi: erc20Abi, functionName: 'approve', args: [to, amount],
          }), `Approving ${symbol}…`)
        }
      }
      const hash = await send(to, data, status)
      await refresh().catch(() => {}) // A balance read failure cannot undo a confirmed transaction.
      return hash
    })
  }

  return {
    address: wallet?.address, demo: wallet?.demo ?? false, balances, busy: ending ? 'Disconnecting…' : busy,
    connect: login, disconnect: signOut, refresh, needsPermission,
    swap(direction: 'buy' | 'sell', value: string) {
      const buying = direction === 'buy'
      return transact(buying ? 'Buying YD…' : 'Selling YD…', async ({ pool, usdc, yd }) => {
        const amount = swapUnits(direction, value)
        return {
          to: pool, payment: { token: buying ? usdc : yd, amount },
          data: encodeFunctionData({ abi, functionName: buying ? 'buyYD' : 'sellYD', args: [amount] }),
        }
      })
    },
    mintWJW(amount: string) {
      return transact('Minting WJW…', async ({ university, usdc, wjw }) => {
        if (!wjw) throw new Error('This campus does not support WJW.')
        const units = swapUnits('buy', amount)
        return {
          to: university, payment: { token: usdc, amount: units },
          data: encodeFunctionData({ abi, functionName: 'mintWJW', args: [units] }),
        }
      })
    },
    redeemWJW(amount: string) {
      return transact('Redeeming WJW…', async ({ university, wjw }) => {
        if (!wjw) throw new Error('This campus does not support WJW.')
        return {
          to: university,
          data: encodeFunctionData({ abi, functionName: 'redeemWJW', args: [swapUnits('sell', amount)] }),
        }
      })
    },
    publish(id: number, price: number, hash: Hex, currency: 'YD' | 'WJW' = 'YD') {
      return transact(currency === 'WJW' ? 'Minting course…' : 'Publishing course…', async ({ university, wjw }) => {
        if (currency === 'WJW' && !wjw) throw new Error('This campus does not support WJW.')
        return {
          to: university, data: encodeFunctionData({
            abi, functionName: currency === 'WJW' ? 'publishWJW' : 'publish',
            args: [BigInt(id), parseUnits(String(price), 18), hash],
          }),
        }
      })
    },
    buy(id: number, price: number, currency: 'YD' | 'WJW' | 'USDC' = 'YD') {
      return transact('Enrolling…', async ({ university, yd, wjw, usdc }) => {
        const args = [BigInt(id)] as const
        const [[, amount], isWJW] = await Promise.all([
          node.readContract({ address: university, abi, functionName: 'courses', args }),
          wjw ? node.readContract({ address: university, abi, functionName: 'isWJW', args }) : false,
        ])
        if (!amount || amount !== parseUnits(String(price), 18)) throw new Error('Refresh the course price.')
        const token = currency === 'WJW' ? wjw : currency === 'USDC' ? usdc : yd
        if (!token || isWJW !== (currency === 'USDC' || currency === 'WJW')) throw new Error('Refresh the course currency.')
        if (currency === 'USDC' && amount % WJW_PER_USDC_UNIT !== 0n) throw new Error('The price cannot be paid exactly in USDC.')
        return {
          to: university, payment: { token, amount: currency === 'USDC' ? amount / WJW_PER_USDC_UNIT : amount },
          data: encodeFunctionData({ abi, functionName: currency === 'USDC' ? 'buyWithUSDC' : 'buy', args }),
        }
      })
    },
  }
}
