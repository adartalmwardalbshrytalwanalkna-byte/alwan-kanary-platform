import { useCallback, useEffect, useState } from 'react'
import { RefreshCw, Send, ShieldCheck } from 'lucide-react'
import { supabase } from './lib/supabase'

type Thread={id:string;subject:string;priority:string;status:string;created_at:string;created_by:string}
type Message={id:string;thread_id:string;author_id:string;body:string;created_at:string}
const statuses=[['new','جديدة'],['under_review','قيد المراجعة'],['approved_for_execution','معتمدة للتنفيذ'],['in_progress','قيد التنفيذ'],['completed','مكتملة'],['not_approved','غير معتمدة']]

export default function PlatformCorrespondenceAdmin(){
 const [threads,setThreads]=useState<Thread[]>([])
 const [messages,setMessages]=useState<Message[]>([])
 const [selected,setSelected]=useState('')
 const [userId,setUserId]=useState('')
 const [reply,setReply]=useState('')
 const [status,setStatus]=useState('new')
 const [busy,setBusy]=useState(false)
 const [notice,setNotice]=useState('')
 const [error,setError]=useState('')
 const load=useCallback(async()=>{
  if(!supabase)return
  const {data:user}=await supabase.auth.getUser()
  if(!user.user||user.user.app_metadata?.role!=='admin'){setError('هذه الصفحة متاحة لمدير المنصة فقط.');return}
  setUserId(user.user.id)
  const [t,m]=await Promise.all([
   supabase.from('platform_audit_threads').select('id,subject,priority,status,created_at,created_by').order('created_at',{ascending:false}),
   supabase.from('platform_audit_messages').select('id,thread_id,author_id,body,created_at').order('created_at',{ascending:true})
  ])
  if(t.error||m.error){setError('تعذر تحميل المراسلات: '+(t.error?.message||m.error?.message));return}
  setThreads((t.data||[]) as Thread[]);setMessages((m.data||[]) as Message[])
  const next=t.data?.find(x=>x.id===selected)||t.data?.[0]
  if(next){setSelected(next.id);setStatus(next.status)}
 },[selected])
 useEffect(()=>{void load()},[load])
 const active=threads.find(t=>t.id===selected)
 const visible=messages.filter(m=>m.thread_id===selected)
 const send=async(e:React.FormEvent)=>{
  e.preventDefault();if(!supabase||!selected||!reply.trim()||busy)return
  setBusy(true);setError('');setNotice('')
  const {error:e1}=await supabase.from('platform_audit_messages').insert({thread_id:selected,author_id:userId,body:reply.trim()})
  if(e1)setError('تعذر إرسال الرد: '+e1.message)
  else{setReply('');setNotice('تم إرسال الرد إلى المراقب العام.');await load()}
  setBusy(false)
 }
 const saveStatus=async()=>{
  if(!supabase||!active||busy)return
  setBusy(true);setError('');setNotice('')
  const {error:e1}=await supabase.from('platform_audit_threads').update({status,updated_at:new Date().toISOString()}).eq('id',active.id)
  if(e1)setError('تعذر تحديث حالة الملاحظة: '+e1.message)
  else{
   await supabase.from('platform_audit_events').insert({thread_id:active.id,actor_id:userId,event_type:'status_changed',old_status:active.status,new_status:status,note:'تحديث الحالة من لوحة مدير المنصة'})
   setNotice('تم تحديث حالة المراسلة وتسجيل الحدث.')
   await load()
  }
  setBusy(false)
 }
 return <section className="ranking-workspace employee-workspace" dir="rtl">
  <div className="ranking-heading"><div><span className="eyebrow">قناة مباشرة وخاصة</span><h2>المراسلات الرقابية</h2><p>استقبل ملاحظات المراقب العام، راجعها، رد عليها، وحدّث حالة المعالجة. الاعتماد النهائي والإجراء التنفيذي يبقيان لمدير المنصة.</p></div><button className="secondary-btn" onClick={()=>void load()} disabled={busy}><RefreshCw size={16}/> تحديث</button></div>
  {notice&&<p className="setup-note" role="status">{notice}</p>}{error&&<p className="setup-note" role="alert">{error}</p>}
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,300px),1fr))',gap:16}}>
   <div className="platform-control-card"><h3>قائمة الملاحظات</h3>{threads.length===0?<p>لا توجد مراسلات بعد.</p>:threads.map(t=><button key={t.id} type="button" onClick={()=>{setSelected(t.id);setStatus(t.status)}} style={{display:'block',width:'100%',textAlign:'right',padding:12,margin:'7px 0',borderRadius:8,border:selected===t.id?'2px solid #174b39':'1px solid #ddd',background:selected===t.id?'#f1f7f3':'#fff'}}><b>{t.subject}</b><small style={{display:'block',marginTop:4}}>{statuses.find(s=>s[0]===t.status)?.[1]||t.status} · {new Date(t.created_at).toLocaleString('ar')}</small></button>)}</div>
   <div className="platform-control-card"><h3><ShieldCheck size={18}/> متابعة المراسلة</h3>{!active?<p>اختر مراسلة لعرض تفاصيلها.</p>:<>
    <h4>{active.subject}</h4><div style={{display:'grid',gap:9,maxHeight:360,overflowY:'auto'}}>{visible.map(m=><article key={m.id} style={{padding:11,borderRadius:8,background:m.author_id===userId?'#eef6f0':'#f5f5f5'}}><small>{m.author_id===userId?'مدير المنصة':'المراقب العام'} · {new Date(m.created_at).toLocaleString('ar')}</small><p style={{whiteSpace:'pre-wrap',marginBottom:0}}>{m.body}</p></article>)}</div>
    <form onSubmit={send} style={{display:'flex',gap:8,marginTop:12,flexWrap:'wrap'}}><input value={reply} onChange={e=>setReply(e.target.value)} placeholder="اكتب رد مدير المنصة..." required style={{flex:'1 1 200px',padding:11,border:'1px solid #ddd',borderRadius:8}}/><button className="primary-btn" disabled={busy}><Send size={16}/> إرسال الرد</button></form>
    <div style={{display:'flex',gap:8,alignItems:'end',flexWrap:'wrap',marginTop:16}}><label style={{flex:'1 1 190px'}}>حالة المعالجة<select value={status} onChange={e=>setStatus(e.target.value)} style={{display:'block',width:'100%',padding:10,marginTop:5}}>{statuses.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><button className="secondary-btn" onClick={()=>void saveStatus()} disabled={busy||status===active.status}>حفظ الحالة</button></div>
   </>}</div>
  </div>
 </section>
}
