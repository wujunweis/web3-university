import { useQuery } from '@tanstack/react-query'
import { BadgeCheck, ArrowRight } from 'lucide-react'
import { erc20Abi, erc721Abi, formatUnits, isAddressEqual, parseAbi, type Address } from 'viem'
import { usePublicClient } from 'wagmi'
import type { Course } from './api'
import { short } from './Catalog'
import { WJW_PER_USDC_UNIT, type Addresses } from './wallet'

export type CampusContracts = Required<Addresses>

// Whole-token tuition amounts convert to six-decimal test USDC at 10 WJW per USDC.
export function usdcPrice(price:number, balance=0n) {
  const tuition = BigInt(price) * 10n**18n
  // Suggest the missing WJW, rounding up to the smallest test USDC unit.
  const amount = balance < tuition ? tuition - balance : tuition
  return formatUnits((amount + WJW_PER_USDC_UNIT - 1n) / WJW_PER_USDC_UNIT, 6)
}

const events = parseAbi([
  'event Published(uint256 indexed id,address indexed instructor,uint256 price,bytes32 metadataHash)',
  'event Purchased(uint256 indexed id,address indexed learner,address indexed instructor,uint256 price)',
  'event WJWPayment(uint256 indexed id,address indexed learner,address indexed instructor,uint256 usdcAmount,uint256 wjwAmount)',
])

export function WjwSupply({contracts}:{contracts:CampusContracts}) {
  const client = usePublicClient()!
  const supply = useQuery({
    queryKey:['wjw-supply',contracts.wjw], gcTime:0, refetchInterval:10_000,
    queryFn:async()=>{
      const blockNumber=await client.getBlockNumber({cacheTime:0})
      return Promise.all([
        client.readContract({address:contracts.wjw,abi:erc20Abi,functionName:'totalSupply',blockNumber}),
        client.readContract({address:contracts.usdc,abi:erc20Abi,functionName:'balanceOf',args:[contracts.university],blockNumber}),
      ])
    },
  })
  if(!supply.data) return <small>{supply.isError?'Supply unavailable.':'Reading supply…'}</small>
  return <div className="wjw-supply">
    <div className="spread"><small>Issued</small><b>{formatUnits(supply.data[0],18)} WJW</b></div>
    <div className="spread"><small>Backing</small><b>{formatUnits(supply.data[1],6)} USDC</b></div>
    <details><summary>Token contract</summary><p className="mono">{contracts.wjw}</p></details>
  </div>
}

export function CourseLedger({course,contracts,viewer}:{course:Course,contracts:CampusContracts,viewer?:Address}) {
  const client = usePublicClient()!
  const record = useQuery({
    queryKey:['wjw-course',contracts.university,course.id,course.enrolled], refetchInterval:12_000, gcTime:0,
    queryFn:async()=>{
      const id=BigInt(course.id)
      const blockNumber=await client.getBlockNumber({cacheTime:0})
      const args = {address:contracts.university,abi:events,args:{id},fromBlock:0n,toBlock:blockNumber,strict:true} as const
      const [owner, published, sales, payments] = await Promise.all([
        client.readContract({address:contracts.courseToken,abi:erc721Abi,functionName:'ownerOf',args:[id],blockNumber}),
        client.getContractEvents({...args,eventName:'Published'}),
        client.getContractEvents({...args,eventName:'Purchased'}),
        client.getContractEvents({...args,eventName:'WJWPayment'}),
      ])
      if(!isAddressEqual(owner,course.address) || !published[0] || !isAddressEqual(published[0].args.instructor,owner)
        || published[0].args.metadataHash!==course.metadataHash || published[0].args.price!==BigInt(course.price)*10n**18n) {
        throw new Error('Course ownership or metadata mismatch.')
      }
      return {owner, published:published[0], sales, payments}
    },
  })
  if (!record.data) return <small>{record.isError?'Could not verify this course NFT.':'Reading the course NFT…'}</small>
  const {owner,published,sales,payments}=record.data
  const buyer = viewer && sales.find(tx=>isAddressEqual(tx.args.learner,viewer))
  const purchase = buyer || sales.at(-1)
  const conversion = payments.find(tx=>tx.transactionHash===purchase?.transactionHash)
  const total = sales.reduce((sum,tx)=>sum+tx.args.price,0n)
  return <section className="wjw-info" aria-label="WJW course ledger">
    <div className="spread"><strong><BadgeCheck/> Course NFT #{course.id}</strong><small>ERC-721</small></div>
    <div className="spread"><small>Instructor · {course.instructor}</small><b>{short(owner)}</b></div>
    <div className="spread"><small>Tuition received · {sales.length} {sales.length===1?'sale':'sales'}</small>
      <b>{formatUnits(total,18)} WJW</b></div>
    {purchase && <div className="wjw-payment">
      <small>{buyer?'Your payment':'Latest payment'} · Block #{String(purchase.blockNumber)}</small>
      <strong>{conversion ? formatUnits(conversion.args.usdcAmount,6)+' USDC' : formatUnits(purchase.args.price,18)+' WJW'}
        <ArrowRight/> {formatUnits(purchase.args.price,18)} WJW</strong>
    </div>}
    <details><summary>Verify on-chain activity</summary>
      <p>Instructor and NFT owner</p><div className="mono">{owner}</div>
      <p>Course NFT contract</p><div className="mono">{contracts.courseToken}</div>
      <p>WJW token contract</p><div className="mono">{contracts.wjw}</div>
      <p>Course mint · Block #{String(published.blockNumber)}</p><div className="mono">{published.transactionHash}</div>
      {purchase && <><p>Student wallet</p><div className="mono">{purchase.args.learner}</div>
        <p>Payment and enrollment</p><div className="mono">{purchase.transactionHash}</div></>}
    </details>
  </section>
}
