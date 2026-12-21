import { useCallback, useEffect, useState } from 'react'
import { AlertCircle, CheckCircle2, FileText, LogIn, LogOut, MessageSquareText, RefreshCw, Send, ShieldCheck } from 'lucide-react'
import { supabase } from './lib/supabase'

type Thread = { id:string; subject:string; priority:string; status:string; created_at:string; created_by:string; resolution_note?:string|null }
type Message = { id:string; thread_id:string; body:string; created_at:string; author_id:string }
type Attachment = { id:string; file_name:string; file_path:string; mime_type:string|null; created_at:string; url?:string }
type AuditorAccount = { user_id:string; username:string; display_name:string; status:string; created_at:string }
const statuses: Record<string,string> = { new:'جديد', under_review:'قيد المراجعة', approved_for_execution:'معتمد للتنفيذ', in_progress:'قيد التنفيذ', completed:'مكتمل', not_approved:'غير معتمد' }
const priorities: Record<string,string> = { normal:'عادي', important:'مهم', urgent:'عاجل', critical:'عاجل جداً' }

export default function RegulatoryCorrespondence() {
  const [session,setSession]=useState<any>(null)
  const [role,setRole]=useState<'admin'|'platform_auditor'|null>(null)
  const [loginIdentifier,setLoginIdentifier]=useState('')
  const [loginPassword,setLoginPassword]=useState('')
  const [loginError,setLoginError]=useState('')
  const [threads,setThreads]=useState<Thread[]>([])
  const [selected,setSelected]=useState<Thread|null>(null)
  const [messages,setMessages]=useState<Message[]>([])
  const [attachments,setAttachments]=useState<Attachment[]>([])
  const [selectedFile,setSelectedFile]=useState<File|null>(null)
  const [subject,setSubject]=useState('')
  const [body,setBody]=useState('')
  const [reply,setReply]=useState('')
  const [priority,setPriority]=useState('normal')
  const [status,setStatus]=useState('new')
  const [resolutionNote,setResolutionNote]=useState('')
  const [note,setNote]=useState('')
  const [busy,setBusy]=useState(false)
  const [loading,setLoading]=useState(false)
  const [auditorAccounts,setAuditorAccounts]=useState<AuditorAccount[]>([])
  const [auditorUsername,setAuditorUsername]=useState('Mohammed Sadiq')
  const [createdCredentials,setCreatedCredentials]=useState<{username:string;password:string}|null>(null)
  const [auditorName,setAuditorName]=useState('محمد صادق الوهيب')
  const [inviteBusy,setInviteBusy]=useState(false)
  const [inviteNotice,setInviteNotice]=useState('')

  const loadThreads=useCallback(async()=>{
    if(!supabase)return
    setLoading(true)
    const {data,error}=await supabase.from('platform_audit_threads').select('id,subject,priority,status,created_at,created_by,resolution_note').order('created_at',{ascending:false})
    if(error)setNote('تعذر تحميل المراسلات: '+error.message)
    else setThreads((data||[]) as Thread[])
    setLoading(false)
  },[])
  const loadMessages=useCallback(async(thread:Thread)=>{
    const client=supabase
    if(!client)return
    setSelected(thread);setStatus(thread.status);setResolutionNote(thread.resolution_note||'')
    const {data,error}=await client.from('platform_audit_messages').select('id,thread_id,body,created_at,author_id').eq('thread_id',thread.id).order('created_at',{ascending:true})
    if(error)setNote('تعذر تحميل تفاصيل المراسلة: '+error.message)
    else setMessages((data||[]) as Message[])
    const {data:files}=await client.from('platform_audit_attachments').select('id,file_name,file_path,mime_type,created_at').eq('thread_id',thread.id).order('created_at',{ascending:true})
    const linked=await Promise.all((files||[]).map(async(file:any)=>{const {data:urlData}=await client.storage.from('platform-regulatory-attachments').createSignedUrl(file.file_path,3600);return {...file,url:urlData?.signedUrl}}))
    setAttachments(linked)
  },[])

  const loadAuditorAccounts=useCallback(async()=>{
    if(!supabase)return
    const {data,error}=await supabase.from('platform_auditor_access').select('user_id,username,display_name,status,created_at').order('created_at',{ascending:false})
    if(error)setInviteNotice('تعذر تحميل حساب الجهة الرقابية: '+error.message)
    else setAuditorAccounts((data||[]) as AuditorAccount[])
  },[])
  const inviteAuditor=async(e:React.FormEvent)=>{
    e.preventDefault();if(!supabase||!auditorUsername.trim())return
    setInviteBusy(true);setInviteNotice('');setCreatedCredentials(null)
    const {data,error}=await supabase.functions.invoke('invite-platform-auditor',{body:{username:auditorUsername.trim(),display_name:auditorName.trim()||'محمد صادق الوهيب'}})
    if(error||data?.error)setInviteNotice('تعذر إنشاء الحساب: '+(data?.error||error?.message||'خطأ غير معروف'))
    else{setCreatedCredentials({username:data.username,password:data.temporary_password});setInviteNotice('تم إنشاء الحساب المؤقت. اعتمد الحساب ثم أرسل بيانات الدخول لمحمد عبر واتساب.');await loadAuditorAccounts()}
    setInviteBusy(false)
  }
  const setAuditorStatus=async(account:AuditorAccount,nextStatus:string)=>{
    if(!supabase||role!=='admin'||!session?.user)return
    setInviteBusy(true)
    const {error}=await supabase.from('platform_auditor_access').update({status:nextStatus,approved_by:nextStatus==='active'?session.user.id:null,approved_at:nextStatus==='active'?new Date().toISOString():null}).eq('user_id',account.user_id)
    if(error)setInviteNotice('تعذر تحديث اعتماد الحساب: '+error.message)
    else{setInviteNotice(nextStatus==='active'?'تم اعتماد حساب الجهة الرقابية.':'تم تعليق حساب الجهة الرقابية.');await loadAuditorAccounts()}
    setInviteBusy(false)
  }

  useEffect(()=>{
    const client=supabase
    if(!client)return
    let alive=true
    client.auth.getSession().then(async({data})=>{
      if(!alive)return
      const user=data.session?.user
      if(!user){setSession(null);return}
      const appRole=user.app_metadata?.role
      if(appRole==='admin'){setRole('admin');setSession(data.session);void loadThreads();void loadAuditorAccounts();return}
      if(appRole==='platform_auditor'){
        const {data:access}=await client.from('platform_auditor_access').select('status').eq('user_id',user.id).maybeSingle()
        if(!alive)return
        if(access?.status==='active'){setRole('platform_auditor');setSession(data.session);void loadThreads();return}
      }
      await client.auth.signOut({scope:'local'})
      setLoginError('هذا الحساب غير مخوّل للوصول إلى المراسلات الرقابية أو لم يتم تفعيله بعد.')
    })
    const {data:listener}=client.auth.onAuthStateChange((_event,next)=>{
      if(!alive)return
      if(!next){setSession(null);setRole(null)}
    })
    return()=>{alive=false;listener.subscription.unsubscribe()}
  },[loadThreads])

  const signIn=async(e:React.FormEvent)=>{
    e.preventDefault();if(!supabase)return
    setBusy(true);setLoginError('')
    const loginValue=loginIdentifier.trim()
    const authEmail=loginValue.includes('@')?loginValue:`${loginValue.toLowerCase().replace(/\\s+/g,'.')}@alwan-kanary.invalid`
    const {data,error}=await supabase.auth.signInWithPassword({email:authEmail,password:loginPassword})
    if(error){setLoginError('تعذر تسجيل الدخول. تحقق من بيانات الحساب.');setBusy(false);return}
    const user=data.user
    if(user.app_metadata?.role==='admin'){setRole('admin');setSession(data.session);void loadThreads();void loadAuditorAccounts()}
    else if(user.app_metadata?.role==='platform_auditor'){
      const {data:access}=await supabase.from('platform_auditor_access').select('status').eq('user_id',user.id).maybeSingle()
      if(access?.status==='active'){setRole('platform_auditor');setSession(data.session);void loadThreads()}
      else{await supabase.auth.signOut({scope:'local'});setLoginError('الحساب بانتظار اعتماد مدير المنصة أو موقوف.')}
    }else{await supabase.auth.signOut({scope:'local'});setLoginError('لا يملك هذا الحساب صفة الجهة الرقابية أو إدارة المنصة.')}
    setBusy(false)
  }
  const uploadAttachment=async(threadId:string)=>{
    if(!supabase||!session?.user||!selectedFile)return null
    const file=selectedFile
    if(file.size>10485760){setNote('حجم المرفق يتجاوز 10 ميجابايت.');return false}
    const allowed=['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','image/jpeg','image/png']
    if(!allowed.includes(file.type)){setNote('نوع الملف غير مسموح. ارفع PDF أو Word أو صورة JPG/PNG.');return false}
    const safeName=file.name.replace(/[^\p{L}\p{N}._-]/gu,'_').slice(0,180)
    const path=threadId+'/'+Date.now()+'-'+safeName
    const {error:uploadError}=await supabase.storage.from('platform-regulatory-attachments').upload(path,file,{contentType:file.type,upsert:false})
    if(uploadError){setNote('تعذر رفع المرفق: '+uploadError.message);return false}
    const {error:metaError}=await supabase.from('platform_audit_attachments').insert({thread_id:threadId,uploaded_by:session.user.id,file_name:file.name,file_path:path,mime_type:file.type,size_bytes:file.size})
    if(metaError){setNote('تم رفع الملف لكن تعذر تسجيل بياناته. أبلغ مدير النظام.');return false}
    setSelectedFile(null)
    return true
  }

  const createThread=async(e:React.FormEvent)=>{
    e.preventDefault();if(!supabase||!session?.user||!subject.trim()||!body.trim())return
    setBusy(true);setNote('')
    const {data,error}=await supabase.from('platform_audit_threads').insert({subject:subject.trim(),priority,created_by:session.user.id,status:'new'}).select('id,subject,priority,status,created_at,created_by,resolution_note').single()
    if(error){setNote('تعذر إرسال التوجيه: '+error.message);setBusy(false);return}
    const {error:messageError}=await supabase.from('platform_audit_messages').insert({thread_id:data.id,author_id:session.user.id,body:body.trim()})
    if(messageError)setNote('تم إنشاء المراسلة لكن تعذر حفظ نص الرسالة. تواصل مع الدعم.')
    else{const attachmentResult=await uploadAttachment(data.id);setSubject('');setBody('');setPriority('normal');setNote(attachmentResult===false?'تم إرسال المراسلة، لكن لم يكتمل إرفاق الملف.':'تم إرسال المراسلة وتسجيلها في سجل المتابعة.');await loadThreads();await loadMessages(data as Thread)}
    setBusy(false)
  }
  const sendReply=async(e:React.FormEvent)=>{
    e.preventDefault();if(!supabase||!session?.user||!selected||!reply.trim())return
    setBusy(true);const {error}=await supabase.from('platform_audit_messages').insert({thread_id:selected.id,author_id:session.user.id,body:reply.trim()})
    if(error)setNote('تعذر إرسال الرد: '+error.message)
    else{const attachmentResult=await uploadAttachment(selected.id);setReply('');setNote(attachmentResult===false?'تم إرسال الرد، لكن لم يكتمل إرفاق الملف.':'تم إرسال الرد.');await loadMessages(selected)}
    setBusy(false)
  }
  const updateStatus=async()=>{
    if(!supabase||!selected||role!=='admin')return
    setBusy(true);const {error}=await supabase.from('platform_audit_threads').update({status,resolution_note:resolutionNote.trim()||null}).eq('id',selected.id)
    if(error)setNote('تعذر تحديث الحالة: '+error.message)
    else{setNote('تم تحديث حالة المراسلة وتسجيل التغيير.');const updated={...selected,status,resolution_note:resolutionNote.trim()||null};setSelected(updated);await loadThreads()}
    setBusy(false)
  }
  const logout=async()=>{await supabase?.auth.signOut({scope:'local'});setSession(null);setRole(null);setSelected(null);setThreads([])}
  if(!session||!role)return <section className="regulatory-shell" dir="rtl"><div className="regulatory-login"><div className="regulatory-brand"><ShieldCheck size={30}/><span>شركة ألوان الكناري</span></div><h2>المراسلات الرقابية</h2><p>بوابة خاصة وآمنة للجهة الرقابية العليا ومدير المنصة فقط.</p><form onSubmit={signIn}><label>اسم المستخدم أو البريد الإلكتروني<input autoComplete="username" required value={loginIdentifier} onChange={e=>setLoginIdentifier(e.target.value)} placeholder="Mohammed Sadiq"/></label><label>كلمة المرور<input type="password" autoComplete="current-password" required value={loginPassword} onChange={e=>setLoginPassword(e.target.value)}/></label>{loginError&&<p className="regulatory-error">{loginError}</p>}<button className="primary-btn" disabled={busy}><LogIn size={17}/> {busy?'جارٍ التحقق...':'دخول آمن'}</button></form></div></section>
  return <section className="regulatory-shell" dir="rtl">
    <header className="regulatory-header"><div><span className="regulatory-kicker">قناة اتصال داخلية محمية</span><h2><MessageSquareText size={24}/> المراسلات الرقابية</h2><p>{role==='admin'?'مدير المنصة — صاحب الاعتماد والتنفيذ النهائي':'الجهة الرقابية العليا — إرسال التوجيهات ومتابعة التنفيذ'}</p></div><div className="regulatory-header-actions"><button className="secondary-btn" onClick={()=>void loadThreads()}><RefreshCw size={16}/> تحديث</button><button className="secondary-btn" onClick={logout}><LogOut size={16}/> خروج</button></div></header>
    {note&&<div className="regulatory-note" role="status">{note}</div>}
    {role==='admin'&&<section className="regulatory-access"><div><span className="regulatory-kicker">إدارة حساب الجهة الرقابية</span><h3>دعوة محمد صادق الوهيب واعتماد دخوله</h3><p>أنشئ حساباً مؤقتاً دون بريد إلكتروني. ستظهر كلمة المرور مرة واحدة لنسخها وإرسالها عبر واتساب، ويبقى الحساب معلقاً حتى تعتمد تفعيله.</p></div><form onSubmit={inviteAuditor}><label>الاسم الكامل<input value={auditorName} onChange={e=>setAuditorName(e.target.value)} required/></label><label>اسم المستخدم<input value={auditorUsername} onChange={e=>setAuditorUsername(e.target.value)} required placeholder="Mohammed Sadiq"/></label><button className="primary-btn" disabled={inviteBusy}><Send size={16}/> إنشاء حساب مؤقت</button></form>{inviteNotice&&<p className="regulatory-note" role="status">{inviteNotice}</p>}{createdCredentials&&<div className="regulatory-note"><strong>بيانات الدخول — تُعرض الآن للنسخ والإرسال عبر واتساب</strong><p>اسم المستخدم: <b>{createdCredentials.username}</b></p><p>كلمة المرور المؤقتة: <b dir="ltr">{createdCredentials.password}</b></p><button className="secondary-btn" type="button" onClick={()=>{void navigator.clipboard?.writeText(`اسم المستخدم: ${createdCredentials.username}\\nكلمة المرور المؤقتة: ${createdCredentials.password}`);setInviteNotice('تم نسخ بيانات الدخول. أرسلها لمحمد عبر واتساب.') }}>نسخ بيانات الدخول</button></div>}<div className="regulatory-account-list">{auditorAccounts.map(account=><article key={account.user_id}><div><strong>{account.display_name}</strong><small>{account.username} · {account.status==='active'?'مفعّل':account.status==='suspended'?'موقوف':'بانتظار الاعتماد'}</small></div><div>{account.status!=='active'?<button className="secondary-btn" disabled={inviteBusy} onClick={()=>void setAuditorStatus(account,'active')}>اعتماد الحساب</button>:<button className="secondary-btn" disabled={inviteBusy} onClick={()=>void setAuditorStatus(account,'suspended')}>تعليق الحساب</button>}</div></article>)}</div></section>}
    <div className="regulatory-grid">
      <aside className="regulatory-list"><div className="regulatory-list-title"><h3>سجل المراسلات</h3><span>{threads.length}</span></div>{loading?<p>جارٍ تحميل المراسلات...</p>:threads.length===0?<p className="regulatory-muted">لا توجد مراسلات حتى الآن.</p>:threads.map(t=><button key={t.id} className={'regulatory-thread '+(selected?.id===t.id?'active':'')} onClick={()=>void loadMessages(t)}><strong>{t.subject}</strong><span>{statuses[t.status]||t.status} · {priorities[t.priority]||t.priority}</span><small>{new Date(t.created_at).toLocaleString('ar')}</small></button>)}</aside>
      <div className="regulatory-content">
        {!selected?<div className="regulatory-empty"><MessageSquareText size={34}/><h3>قناة المراسلات الخاصة</h3><p>اختر مراسلة من القائمة أو ابدأ توجيهاً جديداً. جميع الرسائل مؤرخة ومحفوظة في قاعدة البيانات.</p></div>:<><div className="regulatory-subject"><div><span className="regulatory-kicker">موضوع المراسلة</span><h3>{selected.subject}</h3><p>الأهمية: {priorities[selected.priority]||selected.priority} · الحالة: {statuses[selected.status]||selected.status}</p></div><span className="regulatory-status">{statuses[selected.status]||selected.status}</span></div><div className="regulatory-messages">{messages.map(m=><article key={m.id} className={'regulatory-message '+(m.author_id===session.user.id?'mine':'')}><p>{m.body}</p><small>{new Date(m.created_at).toLocaleString('ar')}</small></article>)}</div>{attachments.length>0&&<div className="regulatory-attachments"><strong>المرفقات</strong>{attachments.map(file=><a key={file.id} href={file.url||'#'} target="_blank" rel="noreferrer">{file.file_name}</a>)}</div>}{role==='admin'&&<div className="regulatory-status-editor"><label>حالة المتابعة<select value={status} onChange={e=>setStatus(e.target.value)}>{Object.entries(statuses).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label>سبب عدم الاعتماد / ملاحظة الإجراء<textarea rows={2} value={resolutionNote} onChange={e=>setResolutionNote(e.target.value)} placeholder="يُطلب توضيح السبب عند عدم الاعتماد..."/></label><button className="secondary-btn" disabled={busy||(status===selected.status&&resolutionNote===(selected.resolution_note||''))} onClick={()=>void updateStatus()}><CheckCircle2 size={16}/> حفظ الحالة</button></div>}<form className="regulatory-reply" onSubmit={sendReply}><label>مرفق اختياري (PDF / Word / صورة)<input type="file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" onChange={e=>setSelectedFile(e.target.files?.[0]||null)}/></label><textarea required rows={3} value={reply} onChange={e=>setReply(e.target.value)} placeholder="اكتب ردك أو تحديث التنفيذ هنا..."/><button className="primary-btn" disabled={busy||!reply.trim()}><Send size={17}/> إرسال الرد</button></form></>}
        {role==='platform_auditor'&&<form className="regulatory-new" onSubmit={createThread}><h3><FileText size={18}/> إرسال توجيه أو ملاحظة جديدة</h3><label>موضوع التوجيه<input required maxLength={180} value={subject} onChange={e=>setSubject(e.target.value)} placeholder="عنوان واضح ومختصر"/></label><label>درجة الأهمية<select value={priority} onChange={e=>setPriority(e.target.value)}>{Object.entries(priorities).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label>مرفق اختياري (PDF / Word / صورة)<input type="file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" onChange={e=>setSelectedFile(e.target.files?.[0]||null)}/></label><label>نص التوجيه أو التوصية<textarea required rows={4} maxLength={10000} value={body} onChange={e=>setBody(e.target.value)} placeholder="اكتب الملاحظة والتوصية المطلوبة..."/></label><button className="primary-btn" disabled={busy}><Send size={17}/> إرسال للمدير</button></form>}
        {role==='admin'&&!selected&&<form className="regulatory-new" onSubmit={createThread}><h3><FileText size={18}/> بدء مراسلة للجهة الرقابية</h3><label>موضوع المراسلة<input required maxLength={180} value={subject} onChange={e=>setSubject(e.target.value)}/></label><label>درجة الأهمية<select value={priority} onChange={e=>setPriority(e.target.value)}>{Object.entries(priorities).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label>مرفق اختياري (PDF / Word / صورة)<input type="file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" onChange={e=>setSelectedFile(e.target.files?.[0]||null)}/></label><label>نص الرسالة<textarea required rows={4} maxLength={10000} value={body} onChange={e=>setBody(e.target.value)}/></label><button className="primary-btn" disabled={busy}><Send size={17}/> إرسال للجهة الرقابية</button></form>}
      </div>
    </div>
    <p className="regulatory-footnote"><AlertCircle size={15}/> لا تملك الجهة الرقابية صلاحية تعديل المنصة أو اعتماد القرارات؛ دورها التوجيه والمتابعة فقط، ويبقى التنفيذ والاعتماد النهائي لمدير المنصة.</p>
  </section>
}
