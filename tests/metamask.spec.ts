import { expect, test, type Page } from '@playwright/test'
import { createPublicClient, hexToString, http, isHex } from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { parseSiweMessage } from 'viem/siwe'

type Request = { method: string; params?: unknown[] }

async function startLogin(page: Page, baseURL: string | undefined, scenario: 'authorized' | 'expired') {
  expect(baseURL).toBe('http://127.0.0.1:5287')
  const account = privateKeyToAccount(generatePrivateKey())
  const rpc = createPublicClient({
    transport: http('http://127.0.0.1:8557', { retryCount: 0, fetchOptions: { redirect: 'error' } }),
  })
  const calls: string[] = []
  const nonces: string[] = []
  const permissions: unknown[][] = []
  // Keep the disposable signer in Node. Only the local campus sign-in challenge can be signed.
  await page.exposeBinding('campusTestRequest', async ({ frame }, { method, params = [] }: Request) => {
    expect(new URL(frame.url()).origin).toBe(baseURL)
    calls.push(method)
    switch (method) {
      case 'eth_accounts':
      case 'eth_requestAccounts':
        return [account.address]
      case 'eth_chainId':
        return '0x539'
      case 'wallet_requestPermissions':
        permissions.push(params)
        if (scenario === 'authorized') return null
        return [{
          parentCapability: 'eth_accounts',
          caveats: [{ type: 'restrictReturnedAccounts', value: [account.address] }],
        }]
      case 'eth_getBlockByNumber':
        if (!isHex(params[0])) throw new Error('Expected the local block number.')
        return rpc.request({ method, params: [params[0], false] })
      case 'personal_sign': {
        if (!isHex(params[0]) || String(params[1]).toLowerCase() !== account.address.toLowerCase()) {
          throw new Error('Unexpected sign-in arguments.')
        }
        const message = hexToString(params[0])
        const challenge = parseSiweMessage(message)
        expect(challenge).toMatchObject({ uri: baseURL, address: account.address, chainId: 1337 })
        if (!challenge.nonce) throw new Error('Missing login nonce.')
        nonces.push(challenge.nonce)
        if (scenario === 'expired' && !permissions.length) return null
        return account.signMessage({ message })
      }
      default:
        throw new Error('Unexpected provider call: ' + method)
    }
  })
  await page.addInitScript(() => {
    const provider = {
      isMetaMask: true,
      on() {},
      removeListener() {},
      async request(input: Request) {
        const bridge = window as typeof window & { campusTestRequest: (input: Request) => Promise<unknown> }
        const result = await bridge.campusTestRequest(input)
        // Throw inside the page so the provider's numeric code survives the test bridge.
        if (result === null && ['wallet_requestPermissions', 'personal_sign'].includes(input.method)) {
          throw Object.assign(new Error('UnauthorizedProviderError'), { code: 4100 })
        }
        return result
      },
    }
    Object.defineProperty(window, 'ethereum', { value: provider })
  })

  await page.goto('/')
  const header = page.getByRole('banner')
  await header.getByRole('button', { name: 'Connect wallet' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Connect MetaMask', exact: true }).click()

  async function verifyWallet() {
    await header.getByRole('button', { name: /^0x/ }).click()
    const wallet = page.getByRole('dialog', { name: 'Your wallet' })
    await expect(wallet.getByText(account.address, { exact: true })).toBeVisible()
    await expect(wallet.getByText('5 WJW', { exact: true })).toBeVisible()
    await expect(wallet.getByText('100 USDC', { exact: true })).toBeVisible()
    await expect(wallet.getByText('1.00000 ETH', { exact: true })).toBeVisible()
    expect(await (await page.request.get('/api/me')).json()).toEqual({ address: account.address })
  }

  return { calls, nonces, permissions, verifyWallet }
}

test('an authorized MetaMask account signs in once and restores after reload', async ({ page, baseURL }) => {
  const { calls, verifyWallet } = await startLogin(page, baseURL, 'authorized')
  await verifyWallet()
  expect(calls).toContain('eth_getBlockByNumber')
  expect(calls).not.toContain('wallet_requestPermissions')
  const beforeReload = calls.length
  await page.reload()
  await verifyWallet()
  expect(calls.slice(beforeReload)).toContain('eth_accounts')
  expect(calls.slice(beforeReload)).not.toContain('eth_requestAccounts')
  expect(calls).not.toContain('wallet_requestPermissions')
  expect(calls.filter(method => method === 'personal_sign')).toHaveLength(1)
})

test('a 4100 on personal_sign requires an explicit reconnect and a fresh challenge', async ({ page, baseURL }) => {
  const { calls, nonces, permissions, verifyWallet } = await startLogin(page, baseURL, 'expired')
  const reconnect = page.getByRole('dialog').getByRole('button', { name: 'Reconnect MetaMask', exact: true })
  await expect(reconnect).toBeEnabled()
  expect(await (await page.request.get('/api/me')).json()).toEqual({ address: null })
  expect(nonces).toHaveLength(1)
  expect(permissions).toHaveLength(0)

  await reconnect.click()
  await verifyWallet()
  expect(permissions).toEqual([[{ eth_accounts: {} }]])
  expect(calls.filter(method => method === 'personal_sign' || method === 'wallet_requestPermissions'))
    .toEqual(['personal_sign', 'wallet_requestPermissions', 'personal_sign'])
  expect(nonces).toHaveLength(2)
  expect(nonces[1]).not.toBe(nonces[0])
})
