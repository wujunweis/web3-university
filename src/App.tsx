import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDownUp, ArrowLeftRight, ArrowUpRight, BadgeCheck, BookOpen, Box, Orbit, Check, CircleAlert, Compass, GraduationCap, LoaderCircle, LogOut, Wallet, X } from 'lucide-react'
import { BaseError, formatUnits, parseUnits, type Hex } from 'viem'
import { poolReserves, recentTransfers, useWallet } from './wallet'
import { api, type Course } from './api'
import { Catalog, short, tuition } from './Catalog'
import { CoursePage } from './CoursePage'
import { Studio } from './Studio'
import { WjwSupply, usdcPrice, type CampusContracts } from './Wjw'

const Classroom = lazy(()=>import('./Classroom'))
const CourseGraph = lazy(()=>import('./CourseGraph'))
const WalletDashboard = lazy(()=>import('./WalletDashboard').then(m=>({default:m.WalletDashboard})))
type Page = keyof typeof tabs
type Panel = 'Connect wallet' | 'Swap tokens' | 'Your wallet' | 'Confirm purchase' | 'WJW tokens'
type Payment = 'USDC' | 'YD' | 'WJW'
export type Run = (task:()=>Promise<void>, label?:string)=>void
const tabs = { Explore: Compass, Classroom: Box, Graph: Orbit, Wallet, 'My learning': BookOpen, Teach: GraduationCap }

// A failed optional bundle must leave the in-memory signer and navigation mounted.
class PageBoundary extends Component<{children:ReactNode, home:()=>void}, {failed:boolean}> {
  state = {failed:false}
  static getDerivedStateFromError() { return {failed:true} }
  render() {
    if (!this.state.failed) return this.props.children
    return <div className="empty">
      <h2>This view could not load</h2>
      <p>You can still use the wallet menu and browse courses.</p>
      <button className="primary" onClick={this.props.home}>Back to Explore</button>
    </div>
  }
}

function Dialog({ title, children, close, busy }: {title:string, children:ReactNode, close:()=>void, busy:boolean}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(()=> {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  },[])
  return <dialog ref={ref} aria-labelledby="dialog-heading" onCancel={e=>{ e.preventDefault(); close() }}
    onClick={e=>{if (e.target===ref.current) close()}}>
    <section className="dialog-body stack">
      <div className="spread"><h2 id="dialog-heading">{title}</h2>
        <button onClick={close} disabled={busy} aria-label="Close" className="icon"><X/></button></div>
      {children}
    </section>
  </dialog>
}

function reserveAmount(value:string) {
  const [units, fraction] = value.split('.')
  return BigInt(units).toLocaleString('en-US') + (fraction ? '.' + fraction : '')
}

function Exchange({ wallet, submit, price, token='YD' }: {
  wallet:ReturnType<typeof useWallet>, submit:(kind:'buy'|'sell',amount:string)=>void, price:number, token?:'YD'|'WJW'
}) {
  const [buy, change] = useState(true)
  const wjw = token==='WJW'
  const [amount, setAmount] = useState(wjw ? usdcPrice(price) : String(Math.max(1, Math.ceil((price - Number(wallet.balances.yd)) / 10))))
  const balance = buy ? wallet.balances.usdc : wjw ? wallet.balances.wjw : wallet.balances.yd
  const action = wjw ? (buy?'Mint WJW':'Redeem WJW') : 'Swap tokens'
  const valid = /^\d*\.?\d+$/.test(amount) && Number(amount) > 0 &&
    (amount.split('.')[1]?.length ?? 0) <= (buy ? 6 : 5)
  const output = valid ? formatUnits(parseUnits(amount, buy ? 6 : 5), buy ? 5 : 6) : '0'
  const decimals = buy ? 6 : 18
  const insufficient = valid && parseUnits(balance,decimals)<parseUnits(amount,decimals)
  const length = Math.max(amount.length, output.length)
  const field = length > 15 ? 'swap-field compact wide' : length > 9 ? 'swap-field compact' : 'swap-field'
  return <>
    <label className={field}>
      <span className="swap-caption">You pay <small>Available {balance}</small></span>
      <span className="spread"><input inputMode="decimal" aria-label="You pay" placeholder="0" maxLength={24}
        value={amount} onChange={e=>setAmount(e.target.value)} />
        <b>{buy?'USDC':token}</b></span>
    </label>
    <button className="reverse" onClick={()=>{change(!buy);setAmount(output)}} aria-label="Reverse swap"><ArrowDownUp/></button>
    <div className={field}><span className="swap-caption">You receive</span>
      <div className="spread"><strong>{output}</strong>
        <b>{buy?token:'USDC'}</b></div>
    </div>
    <p className="swap-rate"><strong>1 test USDC = 10 {token}</strong>
      {wjw ? (buy?'Deposit test USDC to mint WJW in your wallet. You may need to approve the deposit first.'
        :'Redeem your WJW to burn the tokens and recover their test USDC backing.')
        :'The pool may request a token approval before the swap.'}</p>
    {!valid && <small>Enter a positive number with up to {buy?6:5} decimals.</small>}
    <button className="primary" disabled={!valid || insufficient}
      onClick={()=>submit(buy?'buy':'sell',amount)}>{insufficient ? 'Insufficient balance' : action}</button>
  </>
}

function Purchase({course,token,wallet,confirm}:{
  course:Course, token:Payment, wallet:ReturnType<typeof useWallet>, confirm:()=>void
}) {
  const usdc = token==='USDC'
  const balance = usdc ? wallet.balances.usdc : token==='WJW' ? wallet.balances.wjw : wallet.balances.yd
  const amount = usdc ? usdcPrice(course.price) : String(course.price)
  const decimals = usdc ? 6 : 18
  const after = parseUnits(balance,decimals)-parseUnits(amount,decimals)
  return <>
    <h3>{course.title}</h3>
    <div className="spread"><span>Course #{course.id}</span><strong className="token-amount">{tuition(course)}</strong></div>
    <div className="payment-summary">
      <div className="spread">Your balance<b>{balance} {token}</b></div>
      <div className="spread">You pay<b>{amount} {token}</b></div>
      {after>=0n && <div className="spread">After payment<b>{formatUnits(after,decimals)} {token}</b></div>}
    </div>
    <div className="wjw-info">
      <strong className="payee">{course.instructor} receives <span className="token-amount">{tuition(course)}</span></strong>
      <div className="mono">{course.address}</div>
    </div>
    <p>{usdc ? 'Approve the test USDC amount, then confirm enrollment. The university holds the deposit and issues WJW to the instructor in the same purchase.'
      : 'Approve the '+token+' amount, then confirm enrollment. Tuition goes directly to the instructor.'}</p>
    <button className="primary" disabled={after<0n} onClick={confirm}><Check/>{after<0n?'Insufficient balance':'Confirm purchase'}</button>
  </>
}

export default function App() {
  const wallet = useWallet()
  const cache = useQueryClient()
  const { address, balances } = wallet
  const [page, setPage] = useState<Page>('Explore')
  const [id, setId] = useState(0)
  const [panel, show] = useState<Panel>()
  const [payment, setPayment] = useState<Payment>('YD')
  const [error, setError] = useState('')
  const [task, setTask] = useState('')
  const [receipt, setReceipt] = useState<{label:string,hash:Hex}>()
  const status = wallet.busy || task
  const courses = useQuery({
    queryKey:['courses',address], queryFn:()=>api<{courses:Course[]}>('/api/courses'), retry:false, enabled:!wallet.busy,
  })
  const detail = useQuery({
    queryKey:['detail',id,address], queryFn:()=>api<{course:Course}>('/api/courses/'+id),
    enabled:!!id && !wallet.busy, retry:false, gcTime:0,
  })
  const config = useQuery({queryKey:['contracts'], queryFn:()=>api<{addresses:CampusContracts}>('/api/config')})
  const current = detail.data?.course
  const addresses = config.data?.addresses
  const reserves = useQuery({
    queryKey:['reserves',addresses?.pool], queryFn:()=>poolReserves(addresses!),
    enabled:!!addresses && panel==='Swap tokens', gcTime:0,
  })
  const transfers = useQuery({
    queryKey:['transfers',address,addresses?.yd], queryFn:()=>recentTransfers(addresses!,address!),
    enabled:!!addresses && !!address && panel==='Your wallet', gcTime:0,
  })
  useEffect(()=>{ setReceipt(undefined) },[address])
  useEffect(()=>{
    if (!receipt) return
    const timer = setTimeout(()=>setReceipt(undefined),9000)
    return ()=>clearTimeout(timer)
  },[receipt])
  function go(tab:Page, courseId=0) {
    if (tab==='Wallet' && address) {
      void wallet.refresh().catch(()=>setError('Could not refresh the balance. Check the local network.'))
      void cache.invalidateQueries({queryKey:['wallet-activity']})
    }
    setPage(tab)
    setId(courseId)
    setError('')
    show(undefined)
    window.scrollTo(0,0)
  }
  function dialog(view?: Panel) {
    setError('')
    if (view === 'Your wallet') {
      void wallet.refresh().catch(()=>setError('Could not update the wallet balance. Check the local network.'))
    }
    show(view)
  }
  const [swapAfterLogin, setSwapAfterLogin] = useState(false)
  function swap() {
    if (!address) setSwapAfterLogin(true)
    dialog(address ? 'Swap tokens' : 'Connect wallet')
  }
  const connect = () => dialog('Connect wallet')
  const issue = () => dialog(address?'WJW tokens':'Connect wallet')
  const run: Run = async (work,label='Working…')=>{
    if (status) return
    setTask(label)
    setError('')
    try {
      await work()
    } catch (e) {
      setError(e instanceof BaseError ? e.shortMessage : e instanceof Error ? e.message : 'Try again.')
    } finally { setTask('') }
  }
  function login(kind:'demo'|'metamask') {
    run(async()=>{ await wallet.connect(kind); dialog(swapAfterLogin ? 'Swap tokens' : undefined); setSwapAfterLogin(false) })
  }
  function confirmed(label:string,hash:Hex) {
    setReceipt({label,hash})
    void cache.invalidateQueries({queryKey:['wallet-activity']})
    void cache.invalidateQueries({queryKey:['wjw-course']})
    void cache.invalidateQueries({queryKey:['courses']})
  }
  function update(course:Course) {
    cache.setQueryData(['detail',course.id,address],{course})
    void cache.invalidateQueries({queryKey:['courses']})
  }
  const problem = error && <p role="alert"><CircleAlert/>{error}</p>
  const indicator = status && <div role="status"><LoaderCircle className="spin"/>{status}</div>
  const loadError = id ? detail.error : courses.error

  return <>
    <header><div className="wrap top">
      <button className="brand" disabled={!!task} onClick={()=>go('Explore')}><img src="/images/mark.svg" alt=""/>YD University</button>
      <nav>{(Object.keys(tabs) as Page[]).map(tab=>{
        const Icon=tabs[tab]
        return <button key={tab} aria-current={tab===page?'page':undefined}
          onClick={()=>go(tab)} disabled={!!task}><Icon/>{tab}</button>
      })}</nav>
      <div className="actions">
        <button className="swap" onClick={swap} disabled={!!status}><ArrowLeftRight/>Swap</button>
        <button className="primary wallet" onClick={()=>dialog(address?'Your wallet':'Connect wallet')} disabled={!!status}>
          <Wallet/>{address ? short(address) : 'Connect wallet'}</button>
      </div>
    </div></header>
    <main className="wrap">
      <PageBoundary key={page+id} home={()=>go('Explore')}>
      <Suspense fallback={<div role="status">Loading {page}…</div>}>
      {!panel && problem}
      {page==='Wallet' ? <WalletDashboard key={address} wallet={wallet} addresses={addresses}
        busy={!!status} swap={swap} issue={issue} connect={connect}/> :
      loadError ? <div className="empty"><h2>Could not load courses</h2><p>{loadError.message}</p>
        <button className="primary" onClick={()=>id ? detail.refetch() : courses.refetch()}>Retry</button></div> :
      id ? current && <CoursePage key={id + String(address)} course={current} address={address} balances={balances}
        back={()=>go(page)} backLabel={page} buy={token=>{setPayment(token);dialog('Confirm purchase')}} swap={swap} issue={issue} connect={connect}
        contracts={addresses} run={run} busy={!!status} update={update}
        onAward={hash=>{confirmed('Certificate issued · +5 YD',hash);void wallet.refresh().catch(()=>{})}}/> :
      page==='Teach' ? address ? <Studio key={address} address={address} run={run} busy={!!status}
        publish={wallet.publish} done={(course,hash)=>{
          if(hash) confirmed(course.currency==='WJW'?'Course NFT minted':'Course published',hash)
          update(course)
          void cache.invalidateQueries({queryKey:['drafts']})
          go('Teach',course.id)
        }}/> : <div className="empty"><GraduationCap/><h1>Teach a course</h1>
        <p>Sign in to publish a course and receive tuition in YD or WJW.</p><button className="primary" onClick={connect}>Connect wallet</button></div> :
      courses.data && page==='Classroom' ? <Classroom courses={courses.data.courses} address={address} open={n=>go(page,n)}/> :
      courses.data && page==='Graph' ? <CourseGraph courses={courses.data.courses} open={n=>go(page,n)}/> :
      courses.data && <Catalog enter={go} key={page} library={page==='My learning'} courses={courses.data.courses}
        open={n=>go(n?page:'Explore',n)} connect={address?undefined:connect}/>}
      {page!=='Wallet' && !status && (id ? detail.isLoading : courses.isLoading) && <div role="status">Loading courses…</div>}
      </Suspense>
      </PageBoundary>
    </main>
    <footer className="wrap spread"><span>YD University</span><span><i/>University Local · Chain 1337 · Test tokens</span></footer>

    {panel && <Dialog title={panel} close={()=>{ if(!status) { setSwapAfterLogin(false); dialog() } }} busy={!!status}>
      <fieldset className="stack" disabled={!!status}>
        {panel==='Connect wallet' && <>
          <p>Sign a one-time message to sign in. New wallets get 100 test USDC, 5 YD and 1 test ETH for gas.</p>
          <button className="primary" onClick={()=>login('metamask')}><Wallet/>{wallet.needsPermission?'Reconnect MetaMask':'Connect MetaMask'}</button>
          {wallet.needsPermission && <small>In MetaMask, open the connection for {location.host}. Check that your account and University Local (chain 1337) are both allowed under site permissions.</small>}
          <button className="soft" onClick={()=>login('demo')}>Try demo wallet<ArrowUpRight/></button>
          <small>Your demo wallet lasts until you reload or disconnect. Use MetaMask to return to the same account on this local network.</small>
        </>}
        {panel==='Swap tokens' && <Exchange wallet={wallet} price={current?.currency==='WJW'?25:current?.price||25}
          submit={(kind,amount)=>run(async()=>{
            const hash=await wallet.swap(kind,amount)
            confirmed('Swap confirmed',hash); dialog()
          })}/>}
        {panel==='WJW tokens' && <>
          <Exchange wallet={wallet} token="WJW" price={current?.currency==='WJW'?current.price:20}
            submit={(kind,amount)=>run(async()=>{
              const hash=kind==='buy'?await wallet.mintWJW(amount):await wallet.redeemWJW(amount)
              confirmed(kind==='buy'?'WJW minted':'WJW redeemed',hash)
              dialog()
            })}/>
          {addresses && <WjwSupply contracts={addresses}/>}
        </>}
        {panel==='Swap tokens' && reserves.data && <small className="pool-reserves">
          <span>Pool reserves</span>
          <span>{reserveAmount(reserves.data.usdc)} USDC</span>
          <span>{reserveAmount(reserves.data.yd)} YD</span>
        </small>}
        {panel==='Your wallet' && address && <>
          <p className="mono">{address}</p>
          <div className="values"><b>{balances.yd} YD</b><b>{balances.usdc} USDC</b><b>{balances.wjw} WJW</b><b>{Number(balances.eth).toFixed(5)} ETH</b></div>
          <small>{wallet.demo?'Temporary demo account':'MetaMask'} · Test tokens only</small>
          <button className="soft" onClick={issue}>Mint or redeem WJW</button>
          <b>Recent token transfers</b>
          {transfers.isError && <small>Transfer records are unavailable.</small>}
          {transfers.data?.map(tx=><div key={tx.hash+tx.index} className="spread transfer">
            <small title={tx.hash}>#{tx.block} · {short(tx.hash)}</small>
            <strong>{tx.amount}</strong>
          </div>)}
          <details><summary>Contract addresses</summary>{addresses && Object.entries(addresses).map(([k,v])=>
            <p key={k} className="mono">{k.toUpperCase()}<br/>{v}</p>)}</details>
          <button className="primary" onClick={swap}><ArrowLeftRight/>Swap tokens</button>
          <button className="soft" onClick={()=>go('Wallet')}>View wallet activity<ArrowUpRight/></button>
          <button className="soft" onClick={()=>run(async()=>{await wallet.disconnect();cache.removeQueries({queryKey:['drafts']});go('Explore')})}><LogOut/>Disconnect</button>
        </>}
        {panel==='Confirm purchase' && current && address && <Purchase course={current} wallet={wallet} token={payment}
          confirm={()=>run(async()=>{
            const hash = await wallet.buy(current.id,current.price,payment)
            dialog(); confirmed('Enrollment confirmed',hash)
            await detail.refetch()
          })}/>}
      </fieldset>
      {indicator}{problem}
    </Dialog>}
    {!panel && status && <div className="notice">{indicator}</div>}
    {!panel && !status && receipt && <div className="notice" role="status"><BadgeCheck/>{receipt.label}
      <button title="Copy transaction hash" onClick={()=>navigator.clipboard.writeText(receipt.hash)}>{short(receipt.hash)}</button>
      <button aria-label="Dismiss" onClick={()=>setReceipt(undefined)}><X/></button></div>}
  </>
}
