import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { usePublicClient, useTransactionReceipt } from 'wagmi'
import { erc721Abi, formatUnits, isAddressEqual, parseAbi, parseUnits, zeroAddress, type Address, type Hex } from 'viem'
import {
  ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Check, ChevronRight, Coins, Copy, Eye,
  EyeOff, Gem, ReceiptText, Shield, Wallet, X, Zap,
} from 'lucide-react'
import { WJW_PER_USDC_UNIT, type Addresses, type useWallet } from './wallet'
import { short } from './Catalog'
import './wallet-dashboard.css'

type Props = {
  wallet: ReturnType<typeof useWallet>
  addresses?: Addresses
  swap: () => void
  issue: () => void
  connect: () => void
  busy: boolean
}

const events = parseAbi([
  'event Transfer(address indexed from, address indexed to, uint256 value)',
  'event StarterGranted(address indexed learner)',
  'event Published(uint256 indexed id, address indexed instructor, uint256 price, bytes32 metadataHash)',
  'event Purchased(uint256 indexed id, address indexed learner, address indexed instructor, uint256 price)',
  'event Completed(uint256 indexed id, address indexed learner, uint256 tokenId)',
  'event Swapped(address indexed trader, bool buyingYD, uint256 usdcAmount, uint256 ydAmount)',
  'event WJWMinted(address indexed account, uint256 usdcAmount, uint256 wjwAmount)',
  'event WJWRedeemed(address indexed account, uint256 usdcAmount, uint256 wjwAmount)',
  'event WJWPayment(uint256 indexed id, address indexed learner, address indexed instructor, uint256 usdcAmount, uint256 wjwAmount)',
])

type Activity = {
  hash: Hex
  block: bigint
  time: number
  title: string
  course?: bigint
  certificate?: bigint
  courseToken?: bigint
  instructor?: Address
  tuition?: { usdc: bigint; wjw: bigint }
  yd: bigint
  wjw: bigint
  usdc: bigint
}

// A single swap moves two tokens. The university events describe why the tokens moved.
async function readActivity(client: NonNullable<ReturnType<typeof usePublicClient>>, contracts: Addresses, account: Address) {
  const address = [contracts.yd, contracts.usdc, contracts.university, contracts.pool]
  if (contracts.wjw) address.push(contracts.wjw)
  // ERC-721 and ERC-20 Transfer events share a signature but index different fields.
  const [logs, courseMints] = await Promise.all([
    client.getLogs({ address, events, fromBlock: 0n, toBlock: 'latest', strict: true }),
    contracts.courseToken ? client.getContractEvents({
      address: contracts.courseToken, abi: erc721Abi, eventName: 'Transfer', strict: true,
      args: { from: zeroAddress, to: account }, fromBlock: 0n, toBlock: 'latest',
    }) : [],
  ])
  const minted = new Map(courseMints.map(log => [log.transactionHash, log.args.tokenId]))
  const transactions = new Map<Hex, Activity>()
  const mine = (address: Address) => isAddressEqual(account, address)
  for (const log of logs) {
    const hash = log.transactionHash
    const item: Activity = transactions.get(hash) ?? {
      hash, block: log.blockNumber, time: Number(log.blockTimestamp ?? 0n) * 1000,
      title: 'Token transfer', yd: 0n, wjw: 0n, usdc: 0n,
    }
    switch (log.eventName) {
      case 'Transfer': {
        const { from, to, value } = log.args
        if (!mine(from) && !mine(to)) continue
        const token = isAddressEqual(log.address, contracts.yd) ? 'yd'
          : isAddressEqual(log.address, contracts.usdc) ? 'usdc' : 'wjw'
        item[token] += (mine(to) ? value : 0n) - (mine(from) ? value : 0n)
        break
      }
      case 'StarterGranted':
        if (!mine(log.args.learner)) continue
        item.title = 'Starter grant'
        break
      case 'Swapped':
        if (!mine(log.args.trader)) continue
        item.title = log.args.buyingYD ? 'USDC to YD' : 'YD to USDC'
        break
      case 'WJWMinted':
      case 'WJWRedeemed':
        if (!mine(log.args.account)) continue
        item.title = log.eventName === 'WJWMinted' ? 'WJW minted' : 'WJW redeemed'
        break
      case 'Published':
        if (!mine(log.args.instructor)) continue
        item.courseToken = minted.get(hash)
        item.title = item.courseToken ? 'Course minted' : item.yd > 0n ? 'Publishing reward' : 'Course published'
        item.course = log.args.id
        break
      case 'WJWPayment':
      case 'Purchased':
        if (!mine(log.args.instructor) && !mine(log.args.learner)) continue
        item.title = mine(log.args.instructor) ? 'Tuition received' : 'Course enrollment'
        item.course = log.args.id
        item.instructor = log.args.instructor
        if (log.eventName === 'WJWPayment') {
          item.tuition = { usdc: log.args.usdcAmount, wjw: log.args.wjwAmount }
        }
        break
      case 'Completed':
        if (!mine(log.args.learner)) continue
        item.title = 'Completion reward'
        item.course = log.args.id
        item.certificate = log.args.tokenId
        break
    }
    transactions.set(hash, item)
  }
  // Older RPC responses omit blockTimestamp. Look up just the affected local blocks.
  const history = Array.from(transactions.values())
  const missing = new Set(history.filter(item => !item.time).map(item => item.block))
  const times = new Map(await Promise.all(Array.from(missing, async blockNumber => {
    const block = await client.getBlock({ blockNumber })
    return [blockNumber, Number(block.timestamp) * 1000] as const
  })))
  for (const item of history) if (!item.time) item.time = times.get(item.block)!
  return history
}

const assets = {
  yd: { symbol: 'YD', title: 'YD Wallet', use: 'Tuition and rewards', icon: Zap },
  wjw: { symbol: 'WJW', title: 'WJW Wallet', use: 'Course tuition', icon: Coins },
  usdc: { symbol: 'USDC', title: 'Test USDC', use: 'Token exchange', icon: Shield },
  eth: { symbol: 'ETH', title: 'Test Ether', use: 'Network fees', icon: Gem },
}
type Asset = keyof typeof assets
const periods = { '24h': 1, '7d': 7, '30d': 30 }
const date = new Intl.DateTimeFormat('en-US', {
  month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit',
})
const amount = (text: string) => Number(text).toLocaleString('en-US', { maximumFractionDigits: 6 })
const signed = (n: bigint, decimals: number) => (n > 0n ? '+' : '') + formatUnits(n, decimals)

// Both classroom tokens use 18 decimals and the same fixed rate of 10 per USDC.
const value = (yd: bigint, wjw: bigint, usdc: bigint) => yd + wjw + usdc * WJW_PER_USDC_UNIT
const equivalent = (total: bigint) => Number(formatUnits(total, 19)).toLocaleString('en-US', {
  minimumFractionDigits: 2, maximumFractionDigits: 6,
})

function Visibility({ name, hidden, toggle }: { name: string; hidden: boolean; toggle: () => void }) {
  const Icon = hidden ? EyeOff : Eye
  return <button className="wd-eye" aria-label={(hidden ? 'Show ' : 'Hide ') + name} onClick={toggle}>
    <Icon aria-hidden="true" />
  </button>
}

function Trend({ history, total, hidden }: { history: Activity[]; total: bigint; hidden: boolean }) {
  const [period, setPeriod] = useState<keyof typeof periods>('7d')
  const since = Date.now() - periods[period] * 86_400_000
  const transactions = history.filter(row => row.time >= since)
  const changes = transactions.map(row => value(row.yd, row.wjw, row.usdc))
  const net = changes.reduce((sum, n) => sum + n, 0n)
  const points = [total - net]
  for (const change of changes) points.push(points.at(-1)! + change)
  if (!changes.length) points.push(total)
  const scale = Math.max(1, ...points.map(Number))
  const line = points.map((n, i) => `${i / (points.length - 1) * 500},${138 - Number(n) / scale * 126}`).join(' ')
  const [selected, setSelected] = useState<number>()
  const point = selected === undefined ? undefined : transactions[selected - 1]
  const shown = selected === undefined ? total : points[selected] ?? total
  return <section className="wd-panel wd-trend">
    <div className="wd-row">
      <h2>Asset Trends</h2>
      <div className="wd-periods" role="group" aria-label="Chart time range">
        {(Object.keys(periods) as (keyof typeof periods)[]).map(key => <button key={key}
          aria-pressed={period === key} onClick={() => { setPeriod(key); setSelected(undefined) }}>{key}</button>)}
      </div>
    </div>
    {hidden ? <p className="wd-message">Balances hidden</p> : <>
      <strong className="wd-value">{equivalent(shown)} USDC</strong>
      {selected === 0 ? <small>Opening balance</small> : point ? <small>{date.format(point.time)} · Block #{String(point.block)}</small>
        : <small className={net < 0n ? 'wd-negative' : 'wd-positive'}>
          {net > 0n ? '+' : ''}{equivalent(net)} USDC in {period} · {transactions.length} {transactions.length === 1 ? 'transaction' : 'transactions'}
        </small>}
      <svg viewBox="0 0 500 145" preserveAspectRatio="none" className="wd-chart" role="img"
        aria-label={`Combined token balance after each transaction in the last ${period}, from ${equivalent(total - net)} to ${equivalent(total)} USDC`}
        onPointerMove={event => {
          const rect = event.currentTarget.getBoundingClientRect()
          setSelected(Math.round((event.clientX - rect.left) / rect.width * transactions.length))
        }}
        onPointerLeave={() => setSelected(undefined)}>
        <defs><linearGradient id="wd-blue" x1="0" x2="0" y1="0" y2="1">
          <stop stopColor="#729fff" stopOpacity=".52"/><stop offset="1" stopColor="#538aff" stopOpacity=".08"/>
        </linearGradient></defs>
        <polygon points={`0,145 ${line} 500,145`} fill="url(#wd-blue)"/>
        <polyline points={line} fill="none" stroke="#4273e1" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
        {point && selected && <circle cx={selected / transactions.length * 500} cy={138 - Number(shown) / scale * 126}
          r="5" stroke="white" fill="#386cee"/>}
      </svg>
    </>}
  </section>
}

function Changes({ row }: { row: Activity }) {
  return <>
    {row.yd !== 0n && <strong className={row.yd < 0n ? 'wd-negative' : 'wd-positive'}>{signed(row.yd, 18)} YD</strong>}
    {row.wjw !== 0n && <strong className={row.wjw < 0n ? 'wd-negative' : 'wd-positive'}>{signed(row.wjw, 18)} WJW</strong>}
    {row.usdc !== 0n && <strong className={row.usdc < 0n ? 'wd-negative' : 'wd-positive'}>{signed(row.usdc, 6)} USDC</strong>}
  </>
}

function TransactionDetail({ row, close }: { row: Activity; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [copy, setCopy] = useState('Copy transaction hash')
  const { data: receipt } = useTransactionReceipt({ hash: row.hash })
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} aria-labelledby="wd-detail-title" onCancel={close}
    onClick={event => { if (event.target === ref.current) close() }}>
    <section className="dialog-body stack wd-detail">
      <div className="wd-row">
        <h2 id="wd-detail-title">Transaction details</h2>
        <button className="icon" aria-label="Close details" onClick={close}><X/></button>
      </div>
      <div>
        <h3>{row.title}</h3>
        <small>{date.format(row.time)} · Block #{String(row.block)}</small>
      </div>
      <div className="wd-row"><Changes row={row}/></div>
      {row.course && <span>Course #{String(row.course)}{row.certificate && ` · Certificate #${row.certificate}`}</span>}
      {row.courseToken && <span>Instructor NFT · ERC-721 #{String(row.courseToken)}</span>}
      {row.tuition && <div className="payment-summary">
        <div className="spread">Learner paid<b>{formatUnits(row.tuition.usdc, 6)} USDC</b></div>
        <div className="spread">Instructor received<b>{formatUnits(row.tuition.wjw, 18)} WJW</b></div>
      </div>}
      {row.instructor && <div>Instructor<p className="mono">{row.instructor}</p></div>}
      {receipt && <>
        <div>Sender<p className="mono">{receipt.from}</p></div>
        <div>Contract<p className="mono">{receipt.to}</p></div>
        <div>Network fee<p>{formatUnits(receipt.gasUsed * receipt.effectiveGasPrice, 18)} test ETH</p></div>
      </>}
      <div>Transaction hash<p className="mono">{row.hash}</p></div>
      <button className="soft" aria-live="polite" onClick={async () => {
        try {
          await navigator.clipboard.writeText(row.hash)
          setCopy('Copied')
        } catch { setCopy('Select the hash above to copy it') }
      }}>{copy === 'Copied' ? <Check/> : <Copy/>}{copy}</button>
    </section>
  </dialog>
}

function Transactions({ history, hidden }: { history: Activity[]; hidden: boolean }) {
  const [detail, setDetail] = useState<Activity>()
  const [all, showAll] = useState(false)
  const rows = history.slice().reverse()
  return <section className="wd-panel wd-transactions">
    <div className="wd-row">
      <h2>Recent Transactions</h2>
      {rows.length > 4 && <button className="wd-link" aria-expanded={all} onClick={() => showAll(!all)}>
        {all ? 'Show less' : 'View all'}<ArrowUpRight/>
      </button>}
    </div>
    {!rows.length && <p className="wd-message">No token transactions yet.</p>}
    {(all ? rows : rows.slice(0, 4)).map(row => {
      const credit = row.yd || row.wjw
      const incoming = credit > 0n || (credit === 0n && row.usdc > 0n)
      const Icon = credit && row.usdc && (credit > 0n) !== (row.usdc > 0n)
        ? ArrowLeftRight : incoming ? ArrowDownLeft : credit || row.usdc ? ArrowUpRight : ReceiptText
      return <button key={row.hash} className="wd-transaction" onClick={() => setDetail(row)}>
        <Icon className={incoming ? 'wd-positive' : 'wd-negative'} aria-hidden="true"/>
        <span><b>{row.title}</b>
          <small>{row.course ? `Course #${row.course}` : short(row.hash)}</small>
          <small>{date.format(row.time)}</small>
        </span>
        <span className="wd-amount">{hidden ? '••••' : <Changes row={row}/>}<small>Confirmed</small></span>
        <ChevronRight aria-hidden="true"/>
      </button>
    })}
    {detail && <TransactionDetail row={detail} close={() => setDetail(undefined)}/>}
  </section>
}

export function WalletDashboard({ wallet, addresses, swap, issue, connect, busy }: Props) {
  const { address, balances } = wallet
  const tokens: Asset[] = addresses?.wjw ? ['yd', 'wjw', 'usdc', 'eth'] : ['yd', 'usdc', 'eth']
  const client = usePublicClient()
  const cache = useQueryClient()
  const [hidden, setHidden] = useState<Asset[]>([])
  const history = useQuery({
    queryKey: ['wallet-activity', addresses?.university, address, balances],
    enabled: !!address && !!addresses && !!client && !busy,
    queryFn: () => readActivity(client!, addresses!, address!),
    retry: false,
  })
  const total = value(parseUnits(balances.yd, 18), parseUnits(balances.wjw, 18), parseUnits(balances.usdc, 6))
  const privateView = hidden.length > 0
  const display = (token: Asset) => !address ? '—' : hidden.includes(token) ? '••••' : amount(balances[token])
  return <div className="wallet-dashboard">
    <section className="wd-banner">
      <div className="wd-heading">
        <Wallet aria-hidden="true"/>
        <div><h1>My Wallet</h1><p>Course payments · Token swaps · Rewards</p></div>
      </div>
      <div className="wd-total">
        <span>Total token value</span>
        <strong>{!address ? '—' : privateView ? '••••' : equivalent(total)} USDC</strong>
        <span>1 USDC = 10 YD{addresses?.wjw && ' = 10 WJW'} · Gas excluded</span>
        {address && <Visibility name="all balances" hidden={privateView} toggle={() => setHidden(privateView ? [] : tokens)}/>}
      </div>
    </section>
    <div className="wd-inner">
      <div className="wd-row wd-tools">
        <h2>My Wallets</h2>
        <div className="wd-actions">
          {address && addresses?.wjw && <button className="soft" disabled={busy} onClick={issue}>
            <Coins/>Mint WJW
          </button>}
          <button className="primary" disabled={busy} onClick={address ? swap : connect}>
            {address ? <><ArrowLeftRight/>Swap tokens</> : <><Wallet/>Connect wallet</>}
          </button>
        </div>
      </div>
      <div className="wd-cards">
        {tokens.map(token => {
          const { title, symbol, icon: Icon, use } = assets[token]
          const masked = hidden.includes(token)
          return <section className={`wd-card wd-${token}`} key={token}>
            <div className="wd-card-top">
              <span className="wd-emblem"><Icon aria-hidden="true"/></span>
              <div><h3>{title}</h3><small>{address ? short(address) : 'University Local'}</small></div>
              {address && <Visibility name={symbol + ' balance'} hidden={masked}
                toggle={() => setHidden(masked ? hidden.filter(t => t !== token) : [...hidden, token])}/>}
            </div>
            <strong title={address && !masked ? balances[token] + ' ' + symbol : undefined}>{display(token)} {symbol}</strong>
            <span className="wd-purpose">{use}</span>
            <span className="wd-chip" aria-hidden="true"/>
          </section>
        })}
      </div>
      {!address ? <div className="wd-panel wd-signed-out">
        <ReceiptText aria-hidden="true"/>
        <h2>Connect to see your activity</h2>
        <p>View your balances, course payments and rewards on University Local.</p>
      </div> : <>
        <div className="wd-panels">
          <section className="wd-panel">
            <h2>Asset Overview</h2>
            <div className="wd-overview">
              {tokens.map(token => {
                const { symbol, icon: Icon, title, use } = assets[token]
                return <div className={`wd-row wd-${token}`} key={token}>
                  <Icon aria-hidden="true"/>
                  <div><b>{title}</b><small>{use}</small></div>
                  <strong>{display(token)} {symbol}</strong>
                </div>
              })}
            </div>
          </section>
          {history.data ? <Trend history={history.data} total={total} hidden={privateView}/>
            : <div className="wd-panel wd-message">
              {history.isError || !addresses ? <p role="alert">Activity unavailable.
                <button onClick={() => addresses ? history.refetch() : cache.invalidateQueries({ queryKey: ['contracts'] })}>Retry</button></p>
                : <p role="status">Loading wallet activity…</p>}
            </div>}
        </div>
        {history.data && <Transactions key={address} history={history.data} hidden={privateView}/>}
      </>}
    </div>
  </div>
}
