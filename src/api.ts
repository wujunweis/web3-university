import type { Address, Hex } from 'viem'

// Cookies are shared by tabs. A temporary demo signer belongs only to its own tab.
let activeAddress: Address | undefined
export function setWalletAddress(value: Address | undefined) {
  activeAddress = value
}

export async function api<T>(path: string, body?: unknown): Promise<T> {
  const courseRequest = path.startsWith('/api/courses') || path === '/api/drafts'
  const expected = activeAddress
  if (courseRequest && expected) {
    const session = await api<{address: Address|null}>('/api/me')
    if (expected !== activeAddress || session.address?.toLowerCase() !== expected.toLowerCase()) {
      throw new Error('Your wallet session changed. Connect again to continue.')
    }
  }
  const options: RequestInit = body === undefined ? { cache: 'no-store' } : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }
  if (courseRequest && !expected) options.credentials = 'omit'
  const res = await fetch(path, options)
  const payload = await res.json()
  if (!res.ok) throw new Error(payload.error || 'The university server could not complete this request.')
  return payload as T
}

export interface Lesson {
  title: string
  minutes: number
  text?: string
  video?: string
}

export interface Course {
  id: number
  title: string
  description: string
  category: string
  level: string
  instructor: string
  address: Address
  price: number
  currency?: 'YD' | 'WJW'
  cover: string
  lessons: Lesson[]
  enrolled: boolean
  completed: number[]
  certificate: number
  metadataHash: Hex
}
