import { countLength } from './count.length'
export type Brand = {id:string,name:string}
export type Post = {id:string,brand:string,account:string,body:string,at:number|null,state:string,rev:number}
export type Snapshot = {brands:Brand[],posts:Post[]}
type Target = Pick<Post,'brand'|'id'|'rev'>
export type Request =
  | {op:'snapshot'}
  | {op:'brand',name:string}
  | {op:'draft',brand:string,id:string,account:string,body:string}
  | (Target & ({op:'approve'|'cancel'}|{op:'schedule',at:number}|{op:'edit',body:string}))

export const now = () => Math.floor(Date.now()/1000)
export const cap = (account:string) => account === 'x' ? 280 : 500
export const lengthOf = countLength
export const native = (window as Window & {
  __TAURI__?:{core:{invoke:(name:string,args:{request:Request})=>Promise<unknown>}}
}).__TAURI__?.core
const storeKey='postral.rehearsal.v1'
export const send = async (request:Request) => {
  if (native) return native.invoke('dispatch',{request})
  if(navigator.locks) return navigator.locks.request(storeKey,()=>simulate(request))
  return simulate(request)
}

function simulate(q:Request) {
  const db:Snapshot = JSON.parse(localStorage.getItem(storeKey)||'{"brands":[],"posts":[]}')
  let changed=false
  const t = now()
  for(const p of db.posts) {
    if(p.state==='scheduled' && p.at && p.at<=t) {
      p.state=t-p.at>900?'missed':'simulated'
      p.rev++
      changed=true
    }
  }
  if(q.op==='brand') {
    if(!q.name.trim() || db.brands.some(b=>b.name.toLowerCase()===q.name.toLowerCase())) throw Error('brand')
    const id=crypto.randomUUID()
    if(db.brands.some(b=>b.id===id))throw Error('brand')
    db.brands.push({id,name:q.name})
  } else if(q.op!=='snapshot') {
    if(!db.brands.some(b=>b.id===q.brand)) throw Error('brand')
    const p=db.posts.find(p=>p.id===q.id)
    if(q.op==='draft') {
      const {brand,id,account,body}=q
      if(p || !['x','threads'].includes(account) || !body.trim() || countLength(account,body)>cap(account)) throw Error('draft')
      db.posts.unshift({brand,id,account,body,at:0,state:'draft',rev:1})
    } else {
      if(!p || p.brand!==q.brand || p.rev!==q.rev) throw Error('stale')
      if(q.op==='edit' && p.state==='draft' && q.body.trim() && countLength(p.account,q.body)<=cap(p.account)) p.body=q.body
      else if(q.op==='approve' && p.state==='draft') p.state='approved'
      else if(q.op==='schedule' && p.state==='approved' && q.at>t) {
        p.state='scheduled'
        p.at=q.at
      } else if(q.op==='cancel' && p.state==='scheduled') p.state='canceled'
      else throw Error('state')
      p.rev++
    }
  }
  if(changed || q.op!=='snapshot') localStorage.setItem(storeKey,JSON.stringify(db))
  return db
}
