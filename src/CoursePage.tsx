import { useState } from 'react'
import { ArrowLeft, ArrowLeftRight, ArrowRight, Award, GraduationCap, Check, CheckCircle2, Clock3, LockKeyhole, PlayCircle } from 'lucide-react'
import { parseUnits, type Address, type Hex } from 'viem'
import { api, type Course } from './api'
import type { Run } from './App'
import { Cover, minutes, short } from './Catalog'
import { CourseLedger, usdcPrice, type CampusContracts } from './Wjw'

type Props = {
  course:Course, address?:Address, contracts?:CampusContracts, balances:{yd:string,wjw:string,usdc:string}, busy:boolean, backLabel:string,
  connect:()=>void, back:()=>void, buy:(token:'YD'|'WJW'|'USDC')=>void, swap:()=>void, issue:()=>void, update:(course:Course)=>void, onAward:(hash:Hex)=>void, run:Run
}

export function CoursePage({course:c, address, contracts, balances, busy, backLabel,
  connect, back, buy, swap, issue, run, update, onAward}:Props) {
  const wjw = c.currency==='WJW'
  const balance = balances.yd
  const owner = address?.toLowerCase() === c.address.toLowerCase()
  const access = !!address && (c.enrolled || owner)
  const remaining = (course:Course) => course.lessons.findIndex((_,i)=>!course.completed.includes(i))
  const [index, select] = useState(()=>Math.max(0,remaining(c)))
  const lesson = c.lessons[index]
  const finished = c.completed.length === c.lessons.length
  const url='/api/courses/'+c.id
  function mark() {
    run(async()=>{
      const {course} = await api<{course:Course}>(url+'/progress',{index})
      update(course)
      if (remaining(course)>=0) select(remaining(course))
    }, 'Saving progress…')
  }
  function claim() {
    run(async()=>{
      const {course,hash} = await api<{course:Course,hash:Hex|null}>(url+'/complete',{})
      update(course)
      if(hash) onAward(hash)
      window.scrollTo(0,0)
    }, 'Issuing certificate…')
  }

  return <>
    <button className="back" disabled={busy} onClick={back}><ArrowLeft/>{backLabel}</button>
    {access && !!c.certificate && <section className="diploma">
      <Award/><div><div className="kicker">YD University · ERC-721 #{c.certificate}</div>
        <h2>Certificate of completion</h2><p>{c.title} · Awarded to {short(address!)}</p>
        <details><summary>Verify on University Local</summary>
          <p className="mono">ownerOf({c.certificate}) at {contracts?.certificate}</p>
          <p className="mono">Holder {address}</p><p>courseOf({c.certificate}) = {c.id}</p>
        </details>
      </div></section>}
    <section className="course-layout">
      <div className="stack">
        <div className="kicker">{c.category} · Course #{c.id}</div><h1>{c.title}</h1>
        <p>{c.description}</p>
        <div className="facts"><span><GraduationCap/>{c.instructor}</span>
          <span><Clock3/>{minutes(c)} min</span><span>{c.level}</span></div>
        {access ? <section className="box stack reading">
          <span className="kicker">Lesson {index+1} of {c.lessons.length}</span><h2>{lesson.title}</h2>
          {lesson.video && <video key={lesson.video} controls preload="metadata" playsInline src={lesson.video} aria-label={lesson.title}/>}
          {lesson.text && <p>{lesson.text}</p>}
          {c.enrolled && !c.completed.includes(index) && <button disabled={busy} className="primary" onClick={mark}>
            <CheckCircle2/>Mark complete</button>}
          {c.enrolled && c.completed.includes(index) && <strong className="done"><Check/>Lesson complete</strong>}
          {finished && !c.certificate && <button disabled={busy} className="primary" onClick={claim}><Award/>Claim certificate</button>}
        </section> : <Cover course={c}/>}
        <details className="metadata"><summary>On-chain course record</summary>
          <p className="mono">Instructor {c.address}</p><p className="mono">Content hash {c.metadataHash}</p>
        </details>
      </div>
      <aside className="box stack">
        {wjw && !access && <>
          <div className="spread"><h2>{c.price} WJW</h2><small>{usdcPrice(c.price)} test USDC</small></div>
          <p>Pay with test USDC and the contract issues {c.price} WJW directly to {c.instructor}.</p>
          {!address ? <button className="primary" onClick={connect}>Connect wallet<ArrowRight/></button> : <>
            <button className="primary" disabled={busy || parseUnits(balances.usdc,6)<parseUnits(usdcPrice(c.price),6)}
              onClick={()=>buy('USDC')}>Pay {usdcPrice(c.price)} USDC<ArrowRight/></button>
            <small>Available {balances.usdc} USDC · {balances.wjw} WJW</small>
            {parseUnits(balances.wjw,18)>=parseUnits(String(c.price),18)
              ? <button className="soft" disabled={busy} onClick={()=>buy('WJW')}>Pay {c.price} WJW</button>
              : <button className="soft" disabled={busy} onClick={issue}>Mint WJW</button>}
          </>}
          <small>Complete the course to earn 5 YD and a separate student certificate.</small>
        </>}
        {wjw && contracts?.courseToken && <CourseLedger course={c} contracts={contracts} viewer={address}/>}
        {!wjw && !access && <>
          <div className="spread"><h2>{c.price} YD</h2>{address && <small>Balance {balance} YD</small>}</div>
          {!address ? <button className="primary" onClick={connect}>Connect wallet<ArrowRight/></button> :
            Number(balance) < c.price ? <button className="primary" disabled={busy} onClick={swap}><ArrowLeftRight/>Swap for YD</button> :
            <button className="primary" disabled={busy} onClick={()=>buy('YD')}>Buy for {c.price} YD<ArrowRight/></button>}
          <small>Finish all lessons to earn 5 YD and a nontransferable NFT certificate.</small><hr/>
        </>}
        <div className="spread"><h3>{owner?'Instructor preview':'Course outline'}</h3><span>{c.enrolled ? c.completed.length+' / ':''}{c.lessons.length} lessons</span></div>
        {c.enrolled && <progress max={c.lessons.length} value={c.completed.length} aria-label="Lessons finished"/>}
        {c.lessons.map((l,i)=><button className="lesson" key={i} disabled={!access || busy}
          aria-current={access && index===i?'step':undefined} onClick={()=>select(i)}>
          {access ? c.completed.includes(i) ? <CheckCircle2/> : <PlayCircle/> : <LockKeyhole/>}
          <span>{l.title}</span><small>{l.minutes} min</small></button>)}
        {owner && <small>Students pay this wallet directly. Use a second wallet to practice enrollment.</small>}
      </aside>
    </section>
  </>
}
