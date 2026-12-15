import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowUpRight, Check, Plus, X } from 'lucide-react'
import type { Address, Hex } from 'viem'
import { api, type Course } from './api'
import type { Run } from './App'
import { categories, levels, short, tuition } from './Catalog'
import { usdcPrice } from './Wjw'

type Draft = Pick<Course, 'id'|'metadataHash'|'price'|'currency'>
type Props = {
  address:Address, busy:boolean, run:Run,
  publish:(id:number,price:number,hash:Hex,currency?:Course['currency'])=>Promise<Hex>,
  done:(course:Course,hash?:Hex)=>void
}
const covers=['ether','code','swap','nft','lock','token','wjw'].map(name=>'/images/'+name+'.svg')

export function Studio({address,busy,run,publish,done}:Props) {
  const drafts = useQuery({queryKey:['drafts',address],queryFn:()=>api<{courses:Course[]}>('/api/drafts'),gcTime:0})
  const [cover, pick] = useState(covers[0])
  const [error, warn] = useState('')
  const [rows, setRows] = useState([0])
  const [currency, setCurrency] = useState<'YD'|'WJW'>('YD')
  const [priceText, setPrice] = useState('20')
  const wjw = currency==='WJW'
  async function verify(id:number,hash?:Hex) {
    const {course}=await api<{course:Course}>('/api/courses/'+id+'/publish',{})
    done(course,hash)
  }
  async function send(draft:Draft) {
    const hash=await publish(draft.id,draft.price,draft.metadataHash,draft.currency)
    await verify(draft.id,hash)
  }
  function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fields=new FormData(e.currentTarget)
    const lessons=rows.map(id=>({
      title:fields.get('lesson'+id),minutes:Number(fields.get('minutes'+id)),
      text:fields.get('text'+id),video:fields.get('video'+id),
    }))
    const price=Number(fields.get('price'))
    run(async()=>{
      const draft=await api<Pick<Draft,'id'|'metadataHash'>>('/api/courses',{
        title:fields.get('title'),instructor:fields.get('instructor'),price,currency,
        description:fields.get('description'),category:fields.get('category'),level:fields.get('level'),cover,lessons,
      })
      await drafts.refetch()
      await send({...draft,price,currency})
    },'Saving course…')
  }
  return <div className="studio stack">
    <div className="page-head"><h1>Teach a course</h1><p>Publish from {short(address)} to receive tuition directly. Your first publication earns 2 YD.</p></div>
    {!!drafts.data?.courses.length && <div className="box stack"><h3>Unfinished publications</h3>
      <small>Already signed? Check the transaction first. Choose Publish only if the course is missing on-chain.</small>
      {drafts.data.courses.map(d=><div className="spread draft" key={d.id}><strong>{d.title} · {tuition(d)}</strong>
        <button disabled={busy} className="soft" onClick={()=>run(()=>verify(d.id))}>Check transaction</button>
        <button disabled={busy} className="primary" onClick={()=>run(()=>send(d))}>Publish</button>
      </div>)}</div>}
    <form onSubmit={submit}><fieldset disabled={busy} className="stack">
      <div className="box stack">
        <label>Course title<input name="title" required maxLength={120} placeholder="Give your course a name"/></label>
        <label>Instructor name<input name="instructor" required maxLength={80}/></label>
        <div className="pair">
          <label>Tuition token<select value={currency} onChange={e=>setCurrency(e.target.value==='WJW'?'WJW':'YD')}>
            <option value="YD">YD</option><option value="WJW">WJW</option></select></label>
          <label>Price in {currency}<input name="price" type="number" required min={1} max={1000000}
            value={priceText} onChange={e=>setPrice(e.target.value)}/></label>
        </div>
        {wjw && <div className="wjw-info">
          <strong>Course NFT · {short(address)}</strong>
          <p>Mint a nontransferable course NFT to your publishing wallet.
            {Number.isSafeInteger(Number(priceText)) && Number(priceText)>0 && Number(priceText)<=1000000 &&
              <> Students can pay {usdcPrice(Number(priceText))} test USDC or {Number(priceText)} WJW. You receive {Number(priceText)} WJW either way.</>}
          </p>
        </div>}
        <label>Description<textarea name="description" rows={3} required maxLength={2000}/></label>
        <div className="pair"><label>Category<select name="category">{categories.map(x=><option key={x}>{x}</option>)}</select></label>
          <label>Level<select name="level">{levels.map(x=><option key={x}>{x}</option>)}</select></label></div>
        <b>Cover image</b>
        <div className="covers">{(covers.includes(cover)?covers:[cover,...covers]).map((file,i)=>
          <button key={file} type="button" aria-pressed={file===cover} aria-label={'Cover '+(i+1)} onClick={()=>pick(file)}>
            <img src={file} alt=""/>{file===cover && <Check/>}</button>)}</div>
        <label className="upload">Or upload a PNG, JPEG or WebP up to 1 MiB
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{
            const file=e.target.files?.[0]
            if (!file) return
            if(file.size>1048576) { warn('Choose an image up to 1 MiB.'); return }
            const reader=new FileReader()
            reader.onload=()=>{pick(String(reader.result));warn('')}
            reader.onerror=()=>warn('Could not read the image.')
            reader.readAsDataURL(file)
          }}/></label>
        {error && <p role="alert">{error}</p>}
      </div>
      {rows.map((id,i)=><div className="box stack" key={id}>
        <div className="spread"><h3>Lesson {i+1}</h3>{rows.length>1 &&
          <button type="button" aria-label="Remove lesson" onClick={()=>setRows(rows.filter(row=>row!==id))}><X/></button>}</div>
        <div className="pair"><label>Lesson title<input required name={'lesson'+id} maxLength={120}/></label>
          <label>Minutes<input type="number" name={'minutes'+id} min={1} max={1440} required defaultValue={5}/></label></div>
        <label>Lesson text<textarea rows={4} name={'text'+id} maxLength={20000}/></label>
        <label>Video URL<input name={'video'+id} type="url" placeholder="https://example.org/lesson.mp4" maxLength={2048}/></label>
        <small>Add lesson text, a direct video link, or both. People with an external video URL can access it outside this app.</small>
      </div>)}
      <div className="spread"><button className="soft" type="button" disabled={rows.length>=50} onClick={()=>setRows([...rows,rows[rows.length-1]+1])}><Plus/>Add lesson</button>
        <button className="primary">{wjw?'Mint course NFT':'Publish course'}<ArrowUpRight/></button></div>
      <small>The server saves the lessons. Your wallet publishes the course ID, instructor, price and content hash on University Local.</small>
    </fieldset></form>
  </div>
}
