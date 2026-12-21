import { useCallback, useEffect, useState } from 'react'
import { LogOut, RefreshCw, Send, ShieldCheck } from 'lucide-react'
import { supabase } from './lib/supabase'

type Thread = { id:string; subject:string; priority:string; status:string; created_at:string; created_by:string }
type Message = { id:string; thread_id:string; author_id:string; body:string; created_at:string }

const statusLabels:Record<string,string>={new:'جديدة',under_review:'قيد المراجعة',approved_for_execution:'معتمدة للتنفيذ',in_progress:'قيد التنفيذ',completed:'مكتملة',not_approved:'غير معتمدة'}

export default function PlatformAuditorPortal() {
  const [code,setCode]=useState('')
  const [password,setPassword]=useState('')
  const [busy,setBusy]=useState(false)
  const [authorized,setAuthorized]=useState(false)
  const [userId,setUserId]=useState('')
  const [name,setName]=useState('')
  const [threads,setThreads]=useState<Thread[]>([])
  const [messages,setMessages]=useState<Message[]>([])
  const [selected,setSelected]=useState('')
  const [subject,setSubject]=useState('')
  const [body,setBody]=useState('')
  const [reply,setReply]=useState('')
  const [notice,setNotice]=useState('')
  const [error,setError]=useState('')

  const load=useCallback(async()=>{
    if(!supabase)return
    const [t,m]=await Promise.all([
      supabase.from('platform_audit_threads').select('id,subject,priority,status,created_at,created_by').order('created_at',{ascending:false}),
      supabase.from('platform_audit_messages').select('id,thread_id,author_id,body,created_at').order('created_at',{ascending:true})
    ])
    if(t.error||m.error){setError('تعذر تحميل المراسلات: '+(t.error?.message||m.error?.message));return}
    setThreads((t.data||[]) as Thread[])
    setMessages((m.data||[]) as Message[])
    if(!selected&&t.data?.length)setSelected(t.data[0].id)
  },[selected])

  const verify=useCallback(async()=>{
    if(!supabase)return
    const {data}=await supabase.auth.getSession()
    const user=data.session?.user
    if(!user){setAuthorized(false);return}
    const {data:access,error:accessError}=await supabase.from('platform_auditor_access')
      .select('display_name,permission_scopes,status').eq('user_id',user.id).eq('status','active').maybeSingle()
    if(accessError||!access||!access.permission_scopes?.includes('audit_correspondence')){
      await supabase.auth.signOut()
      setAuthorized(false)
      setError('هذا الحساب لا يملك صلاحية مراقب المنصة النشطة. راجع مدير المنصة لاعتماد الصلاحية.')
      return
    }
    setUserId(user.id);setName(access.display_name||user.user_metadata?.full_name||'المراقب العام')
    setAuthorized(true);setError('')
  },[])

  useEffect(()=>{void verify()},[verify])
  useEffect(()=>{if(authorized)void load()},[authorized,load])

  const signIn=async(event:React.FormEvent)=>{
    event.preventDefault()
    if(!supabase||busy)return
    if(!/^[0-9]{4,8}$/.test(code.trim())){setError('أدخل الرقم الوظيفي الصحيح.');return}
    setBusy(true);setError('');setNotice('')
    const {data,error:loginError}=await supabase.auth.signInWithPassword({email:'emp_'+code.trim()+'@employees.alwankanary.invalid',password})
    setBusy(false)
    if(loginError||!data.user){setError('الكود الوظيفي أو كلمة المرور غير صحيحة.');return}
    setPassword('')
    await verify()
  }

  const createThread=async(event:React.FormEvent)=>{
    event.preventDefault()
    if(!supabase||busy||!subject.trim()||!body.trim())return
    setBusy(true);setError('');setNotice('')
    const {data:thread,error:threadError}=await supabase.from('platform_audit_threads').insert({
      subject:subject.trim(),priority:'normal',status:'new',created_by:userId
    }).select('id').single()
    if(threadError){setError('تعذر إنشاء المراسلة: '+threadError.message);setBusy(false);return}
    const {error:messageError}=await supabase.from('platform_audit_messages').insert({thread_id:thread.id,author_id:userId,body:body.trim()})
    if(messageError){setError('تم إنشاء المراسلة لكن تعذر حفظ نصها: '+messageError.message);setBusy(false);return}
    setSubject('');setBody('');setSelected(thread.id);setNotice('تم إرسال الملاحظة مباشرة إلى مدير المنصة.')
    await load();setBusy(false)
  }

  const sendReply=async(event:React.FormEvent)=>{
    event.preventDefault()
    if(!supabase||busy||!selected||!reply.trim())return
    setBusy(true);setError('')
    const {error:sendError}=await supabase.from('platform_audit_messages').insert({thread_id:selected,author_id:userId,body:reply.trim()})
    if(sendError)setError('تعذر إرسال الرد: '+sendError.message)
    else{setReply('');setNotice('تم إرسال الرسالة.');await load()}
    setBusy(false)
  }

  const logout=async()=>{await supabase?.auth.signOut({scope:'local'});setAuthorized(false);setThreads([]);setMessages([]);setUserId('')}

  if(!authorized)return <main dir="rtl" style={{minHeight:'100vh',display:'grid',placeItems:'center',padding:20,background:'#f5f7f5',fontFamily:'Tahoma,Arial,sans-serif'}}>
    <form onSubmit={signIn} style={{width:'min(440px,100%)',background:'#fff',padding:26,borderRadius:18,border:'1px solid #e5e7e5',boxShadow:'0 12px 36px #163d2b12'}}>
      <div style={{textAlign:'center',color:'#174b39'}}><ShieldCheck size={42}/><h1 style={{fontSize:24}}>بوابة المراقب العام</h1><p>دخول مخصص للموظفين الذين اعتمد مدير المنصة صلاحية وصولهم.</p></div>
      <label style={{display:'block',margin:'18px 0'}}>الرقم الوظيفي<input inputMode="numeric" value={code} onChange={e=>setCode(e.target.value.replace(/\\D/g,'').slice(0,8))} required style={{display:'block',width:'100%',padding:13,marginTop:7,border:'1px solid #d7ded9',borderRadius:9}}/></label>
      <label style={{display:'block',margin:'18px 0'}}>كلمة مرور حساب الموظف<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required style={{display:'block',width:'100%',padding:13,marginTop:7,border:'1px solid #d7ded9',borderRadius:9}}/></label>
      {error&&<p role="alert" style={{color:'#a51227'}}>{error}</p>}
      <button disabled={busy} style={{width:'100%',padding:14,border:0,borderRadius:9,background:'#174b39',color:'#fff',fontWeight:700}}>{busy?'جارٍ التحقق...':'دخول المراقب العام'}</button>
    </form>
  </main>

  const active=threads.find(t=>t.id===selected)
  const visibleMessages=messages.filter(m=>m.thread_id===selected)
  return <main dir="rtl" style={{minHeight:'100vh',padding:18,background:'#f5f7f5',fontFamily:'Tahoma,Arial,sans-serif',color:'#25332b'}}>
    <header style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap',background:'#174b39',color:'#fff',padding:16,borderRadius:14}}>
      <div><small>شركة ألوان الكناري للصناعات الغذائية</small><h1 style={{margin:'6px 0',fontSize:22}}>المراسلات الرقابية الخاصة</h1><span>{name} · مراقب عام</span></div>
      <button onClick={()=>void logout()} style={{display:'flex',gap:7,alignItems:'center',padding:10,borderRadius:8,border:0}}><LogOut size={16}/> خروج</button>
    </header>
    {notice&&<p role="status" style={{color:'#174b39'}}>{notice}</p>}{error&&<p role="alert" style={{color:'#a51227'}}>{error}</p>}
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,320px),1fr))',gap:16,marginTop:16}}>
      <section style={{background:'#fff',padding:16,borderRadius:14,border:'1px solid #e3e7e4'}}>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}><h2 style={{fontSize:18}}>إرسال ملاحظة جديدة</h2><button onClick={()=>void load()}><RefreshCw size={16}/></button></div>
        <form onSubmit={createThread}>
          <label style={{display:'block',margin:'12px 0'}}>عنوان الملاحظة<input value={subject} onChange={e=>setSubject(e.target.value)} minLength={3} maxLength={180} required style={{display:'block',width:'100%',padding:11,marginTop:6,border:'1px solid #d7ded9',borderRadius:8}}/></label>
          <label style={{display:'block',margin:'12px 0'}}>التفاصيل<textarea value={body} onChange={e=>setBody(e.target.value)} rows={5} required style={{display:'block',width:'100%',padding:11,marginTop:6,border:'1px solid #d7ded9',borderRadius:8}}/></label>
          <button disabled={busy} style={{display:'flex',gap:8,alignItems:'center',padding:12,border:0,borderRadius:8,background:'#174b39',color:'#fff'}}><Send size={16}/> إرسال إلى مدير المنصة</button>
        </form>
      </section>
      <section style={{background:'#fff',padding:16,borderRadius:14,border:'1px solid #e3e7e4'}}>
        <h2 style={{fontSize:18}}>سجل المراسلات</h2>
        {threads.length===0?<p>لا توجد مراسلات حتى الآن.</p>:threads.map(t=><button key={t.id} onClick={()=>setSelected(t.id)} style={{display:'block',width:'100%',textAlign:'right',padding:12,margin:'8px 0',borderRadius:9,border:selected===t.id?'2px solid #174b39':'1px solid #e3e7e4',background:selected===t.id?'#f1f7f3':'#fff'}}>
          <b>{t.subject}</b><small style={{display:'block',marginTop:5}}>{statusLabels[t.status]||t.status} · {new Date(t.created_at).toLocaleString('ar')}</small>
        </button>)}
      </section>
    </div>
    {active&&<section style={{background:'#fff',padding:16,borderRadius:14,border:'1px solid #e3e7e4',marginTop:16}}>
      <h2 style={{fontSize:19}}>{active.subject}</h2><p>الحالة: {statusLabels[active.status]||active.status}</p>
      <div style={{display:'grid',gap:10}}>{visibleMessages.map(m=><article key={m.id} style={{padding:12,borderRadius:9,background:m.author_id===userId?'#eef6f0':'#f5f5f5'}}>
        <small>{m.author_id===userId?'أنت — المراقب العام':'مدير المنصة'} · {new Date(m.created_at).toLocaleString('ar')}</small><p style={{whiteSpace:'pre-wrap',marginBottom:0}}>{m.body}</p>
      </article>)}</div>
      <form onSubmit={sendReply} style={{display:'flex',gap:8,marginTop:14,flexWrap:'wrap'}}>
        <input value={reply} onChange={e=>setReply(e.target.value)} placeholder="اكتب متابعة أو توضيحاً..." required style={{flex:'1 1 220px',padding:12,border:'1px solid #d7ded9',borderRadius:8}}/>
        <button disabled={busy} style={{padding:12,border:0,borderRadius:8,background:'#174b39',color:'#fff'}}><Send size={16}/> إرسال</button>
      </form>
    </section>}
  </main>
}
