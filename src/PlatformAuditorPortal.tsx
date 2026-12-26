import { useCallback, useEffect, useState } from 'react'
import { Activity, Bell, BookOpen, BriefcaseBusiness, Building2, CalendarDays, CheckCircle2, ClipboardCheck, ClipboardList, FileSignature, LogOut, MessageSquareText, RefreshCw, Send, ShieldCheck, Users } from 'lucide-react'
import { delegatedSupabase as supabase } from './lib/supabase'

type Thread = { id:string; subject:string; priority:string; status:string; created_at:string; created_by:string }
type Message = { id:string; thread_id:string; author_id:string; body:string; created_at:string }
const scopeModules = [
{id:'applicants',title:'ملفات المتقدمين',group:'التوظيف',icon:Users,scopes:['applicants_view','applicants_edit']},
{id:'ranking',title:'ترتيب المتقدمين',group:'التوظيف',icon:ClipboardList,scopes:['ranking_view']},
{id:'reports',title:'التقارير والتحليلات',group:'التوظيف',icon:Activity,scopes:['reports_view']},
{id:'employees',title:'ملفات الموظفين',group:'الموارد البشرية',icon:BriefcaseBusiness,scopes:['employees_view','employees_edit']},
{id:'attendance',title:'الحضور والورديات',group:'الموارد البشرية',icon:ClipboardCheck,scopes:['attendance_view','attendance_manage']},
{id:'leaves',title:'الإجازات',group:'الموارد البشرية',icon:CalendarDays,scopes:['leaves_view','leaves_manage']},
{id:'contracts',title:'العقود',group:'الموارد البشرية',icon:FileSignature,scopes:['contracts_view','contracts_manage']},
{id:'cases',title:'الشكاوى والتحقيقات',group:'الموارد البشرية',icon:ShieldCheck,scopes:['cases_view','cases_manage']},
{id:'departments',title:'الإدارات والأقسام',group:'الإدارة',icon:Building2,scopes:['departments_view','departments_manage']},
{id:'approvals',title:'الاعتمادات والطلبات',group:'الإدارة',icon:CheckCircle2,scopes:['approvals_view','approvals_manage']},
{id:'audit',title:'سجل التدقيق',group:'الإدارة',icon:ShieldCheck,scopes:['audit_view']},
{id:'question_bank',title:'بنك الأسئلة',group:'الاختبارات',icon:BookOpen,scopes:['question_bank_view','question_bank_edit','question_bank_publish']},
{id:'exam_results',title:'نتائج الاختبارات',group:'الاختبارات',icon:ClipboardList,scopes:['exam_results_view','exam_results_review']},
{id:'notifications',title:'التنبيهات',group:'النظام والتنبيهات',icon:Bell,scopes:['notifications_view','notifications_manage']},
{id:'audit_correspondence',title:'المراسلات الرقابية الخاصة',group:'النظام والتنبيهات',icon:MessageSquareText,scopes:['audit_correspondence']}
]

const statusLabels:Record<string,string>={new:'جديدة',under_review:'قيد المراجعة',approved_for_execution:'معتمدة للتنفيذ',in_progress:'قيد التنفيذ',completed:'مكتملة',not_approved:'غير معتمدة'}

export default function PlatformAuditorPortal() {
  const [code,setCode]=useState('')
  const [password,setPassword]=useState('')
  const [newPassword,setNewPassword]=useState('')
  const [confirmPassword,setConfirmPassword]=useState('')
  const [requiresPasswordChange,setRequiresPasswordChange]=useState(false)
  const [busy,setBusy]=useState(false)
  const [authorized,setAuthorized]=useState(false)
  const [userId,setUserId]=useState('')
  const [name,setName]=useState('')
  const [scopes,setScopes]=useState<string[]>([])
  const [selectedModule,setSelectedModule]=useState('')
  const [filterGroup,setFilterGroup]=useState('الكل')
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
      .select('display_name,permission_scopes,status,employee_code,password_changed_at').eq('user_id',user.id).eq('status','active').maybeSingle()
    if(accessError||!access||!Array.isArray(access.permission_scopes)||access.permission_scopes.length===0){
      setAuthorized(false)
      setError('هذا الحساب لا يملك صلاحيات إدارية مفوضة نشطة. راجع مدير المنصة.')
      return
    }
    setUserId(user.id);setName(access.display_name||user.user_metadata?.employee_full_name||'الموظف المفوض');setScopes(access.permission_scopes||[])
    if(access.employee_code==='1016'&&!access.password_changed_at){setRequiresPasswordChange(true);setAuthorized(false);setError('');return}
    setRequiresPasswordChange(false);setAuthorized(true);setError('')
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

  const changeInitialPassword=async(event:React.FormEvent)=>{
    event.preventDefault()
    if(!supabase||busy)return
    if(newPassword.length<10){setError('يجب أن تتكون كلمة المرور الجديدة من 10 أحرف على الأقل.');return}
    if(newPassword!==confirmPassword){setError('تأكيد كلمة المرور غير مطابق.');return}
    setBusy(true);setError('');setNotice('')
    const {error:changeError}=await supabase.auth.updateUser({password:newPassword})
    if(changeError){setBusy(false);setError('تعذر تغيير كلمة المرور: '+changeError.message);return}
    const {data:confirmation,error:confirmationError}=await supabase.functions.invoke('confirm-delegated-password-change')
    setBusy(false)
    if(confirmationError||!confirmation?.success){setError('تم تغيير كلمة المرور، لكن تعذر تسجيل الاعتماد النهائي. يرجى إعادة المحاولة أو التواصل مع مدير المنصة.');return}
    setNewPassword('');setConfirmPassword('');setRequiresPasswordChange(false)
    setNotice(confirmation.notification_sent?'تم تغيير كلمة المرور وإرسال إشعار اعتمادك إلى مدير المنصة.':'تم تغيير كلمة المرور وتسجيلها. تعذر تأكيد وصول الإشعار الفوري إلى جهاز المدير.')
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

  const logout=async()=>{await supabase?.auth.signOut({scope:'local'});setAuthorized(false);setRequiresPasswordChange(false);setThreads([]);setMessages([]);setUserId('');setScopes([]);setSelectedModule('')}

  if(requiresPasswordChange)return <main dir="rtl" style={{minHeight:'100vh',display:'grid',placeItems:'center',padding:20,background:'#f5f7f5',fontFamily:'Tahoma,Arial,sans-serif'}}>
    <form onSubmit={changeInitialPassword} style={{width:'min(460px,100%)',background:'#fff',padding:26,borderRadius:18,border:'1px solid #e5e7e5',boxShadow:'0 12px 36px #163d2b12'}}>
      <div style={{textAlign:'center',color:'#174b39'}}><ShieldCheck size={42}/><h1 style={{fontSize:24}}>تنبيه أمني مهم</h1></div>
      <div role="alert" style={{padding:14,background:'#fff6e8',border:'1px solid #f0d8aa',borderRadius:10,color:'#79521b',lineHeight:1.8}}>
        يجب تغيير كلمة المرور الحالية قبل تفعيل بوابة الإدارة المفوضة. اختر كلمة مرور جديدة وفريدة لا تستخدمها في أي حساب آخر. لن تظهر الواجهات المفوضة قبل إتمام هذه الخطوة.
      </div>
      <label style={{display:'block',margin:'18px 0'}}>كلمة المرور الجديدة<input type="password" autoComplete="new-password" minLength={10} value={newPassword} onChange={e=>setNewPassword(e.target.value)} required style={{display:'block',width:'100%',padding:13,marginTop:7,border:'1px solid #d7ded9',borderRadius:9}}/></label>
      <label style={{display:'block',margin:'18px 0'}}>تأكيد كلمة المرور الجديدة<input type="password" autoComplete="new-password" minLength={10} value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} required style={{display:'block',width:'100%',padding:13,marginTop:7,border:'1px solid #d7ded9',borderRadius:9}}/></label>
      {error&&<p role="alert" style={{color:'#a51227'}}>{error}</p>}{notice&&<p role="status" style={{color:'#174b39'}}>{notice}</p>}
      <button disabled={busy} style={{width:'100%',padding:14,border:0,borderRadius:9,background:'#174b39',color:'#fff',fontWeight:700}}>{busy?'جارٍ حفظ التغيير وإرسال الإشعار...':'تغيير كلمة المرور وتأكيد الاعتماد'}</button>
    </form>
  </main>

  if(!authorized)return <main dir="rtl" style={{minHeight:'100vh',display:'grid',placeItems:'center',padding:20,background:'#f5f7f5',fontFamily:'Tahoma,Arial,sans-serif'}}>
    <form onSubmit={signIn} style={{width:'min(440px,100%)',background:'#fff',padding:26,borderRadius:18,border:'1px solid #e5e7e5',boxShadow:'0 12px 36px #163d2b12'}}>
      <div style={{textAlign:'center',color:'#174b39'}}><ShieldCheck size={42}/><h1 style={{fontSize:24}}>بوابة الإدارة المفوضة</h1><p>دخول مخصص للموظفين الذين اعتمد مدير المنصة صلاحية وصولهم.</p></div>
      <label style={{display:'block',margin:'18px 0'}}>الرقم الوظيفي<input inputMode="numeric" value={code} onChange={e=>setCode(e.target.value.replace(/\\D/g,'').slice(0,8))} required style={{display:'block',width:'100%',padding:13,marginTop:7,border:'1px solid #d7ded9',borderRadius:9}}/></label>
      <label style={{display:'block',margin:'18px 0'}}>كلمة مرور حساب الموظف<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required style={{display:'block',width:'100%',padding:13,marginTop:7,border:'1px solid #d7ded9',borderRadius:9}}/></label>
      {error&&<p role="alert" style={{color:'#a51227'}}>{error}</p>}
      <button disabled={busy} style={{width:'100%',padding:14,border:0,borderRadius:9,background:'#174b39',color:'#fff',fontWeight:700}}>{busy?'جارٍ التحقق...':'دخول الموظف الإداري'}</button>
    </form>
  </main>

  const allowedModules=scopeModules.filter(m=>m.scopes.some(s=>scopes.includes(s)))
  const activeModule=allowedModules.find(m=>m.id===selectedModule)
  if(authorized&&!selectedModule)return <main dir="rtl" style={{minHeight:'100vh',padding:18,background:'#f5f7f5',fontFamily:'Tahoma,Arial,sans-serif',color:'#25332b'}}><header style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap',background:'#174b39',color:'#fff',padding:18,borderRadius:16}}><div><small>شركة ألوان الكناري للصناعات الغذائية</small><h1 style={{margin:'6px 0',fontSize:23}}>بوابة الإدارة المفوضة</h1><span>{name} · موظف إداري مفوض</span></div><button onClick={()=>void logout()} style={{display:'flex',gap:7,alignItems:'center',padding:10,borderRadius:8,border:0}}><LogOut size={16}/> خروج</button></header><section style={{margin:'16px 0',background:'#fff',border:'1px solid #e3e7e4',borderRadius:14,padding:16}}><div style={{display:'flex',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}><div><h2 style={{margin:'0 0 6px'}}>واجهاتك وصلاحياتك المعتمدة</h2><p style={{margin:0,color:'#65736b'}}>تظهر هنا الواجهات التي يجيزها سجل التفويض فقط. لا تتضمن هذه البوابة صلاحيات مدير المنصة.</p></div><span style={{background:'#edf5ef',padding:'7px 12px',borderRadius:20,color:'#174b39'}}>{allowedModules.length} واجهة مفوضة</span></div><div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:14}}>{['الكل',...Array.from(new Set(allowedModules.map(m=>m.group)))].map(g=><button key={g} onClick={()=>setFilterGroup(g)} style={{padding:'8px 13px',borderRadius:20,border:'1px solid #d9e1dc',background:filterGroup===g?'#174b39':'#fff',color:filterGroup===g?'#fff':'#174b39'}}>{g}</button>)}</div><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,220px),1fr))',gap:12,marginTop:16}}>{allowedModules.filter(m=>filterGroup==='الكل'||m.group===filterGroup).map(m=>{const Icon=m.icon;const activeScopes=m.scopes.filter(s=>scopes.includes(s));return <button key={m.id} onClick={()=>setSelectedModule(m.id)} style={{textAlign:'right',padding:16,border:'1px solid #dce5df',borderRadius:14,background:'#fff',color:'#25332b',display:'grid',gap:9}}><span style={{width:46,height:46,borderRadius:12,display:'grid',placeItems:'center',background:'#edf5ef',color:'#174b39'}}><Icon size={24}/></span><b>{m.title}</b><small style={{color:'#65736b'}}>{m.group}</small><small style={{color:'#176b48'}}>{activeScopes.length} نطاق صلاحية مفعل</small></button>})}</div></section><footer style={{textAlign:'center',color:'#718078',fontSize:12}}>دخول محدود وفق الصلاحيات المعتمدة · لا يتيح إدارة حسابات المديرين أو تغيير قرارات مدير المنصة</footer></main>
  if(authorized&&activeModule&&activeModule.id!=='audit_correspondence')return <main dir="rtl" style={{minHeight:'100vh',padding:18,background:'#f5f7f5',fontFamily:'Tahoma,Arial,sans-serif',color:'#25332b'}}><header style={{background:'#174b39',color:'#fff',padding:16,borderRadius:14}}><h1 style={{fontSize:21}}>{activeModule.title}</h1><span>{name}</span><button onClick={()=>setSelectedModule('')} style={{float:'left',padding:9,borderRadius:8}}>العودة إلى الأيقونات</button></header><section style={{background:'#fff',padding:18,borderRadius:14,marginTop:16}}><h2>نطاق الوصول المعتمد</h2><ul>{activeModule.scopes.filter(s=>scopes.includes(s)).map(s=><li key={s}>{s}</li>)}</ul><p style={{padding:12,background:'#fff8e9',borderRadius:9,color:'#765b18'}}>تم التحقق من صلاحية هذا القسم في سجل التفويض. واجهة الإجراءات التفصيلية لهذا القسم تحتاج ربطاً مستقلاً قبل إتاحة تنفيذ التعديلات أو الاعتمادات منه.</p><button onClick={()=>setSelectedModule('')} style={{padding:11,border:0,borderRadius:8,background:'#174b39',color:'#fff'}}>العودة إلى بوابة الإدارة</button></section></main>
  const active=threads.find(t=>t.id===selected)
  const visibleMessages=messages.filter(m=>m.thread_id===selected)
  return <main dir="rtl" style={{minHeight:'100vh',padding:18,background:'#f5f7f5',fontFamily:'Tahoma,Arial,sans-serif',color:'#25332b'}}>
    <button onClick={()=>setSelectedModule('')} style={{marginBottom:12,padding:10,border:'1px solid #d7ded9',borderRadius:8,background:'#fff'}}>← العودة إلى أيقونات بوابة الإدارة</button>
    <header style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap',background:'#174b39',color:'#fff',padding:16,borderRadius:14}}>
      <div><small>شركة ألوان الكناري للصناعات الغذائية</small><h1 style={{margin:'6px 0',fontSize:22}}>المراسلات الرقابية الخاصة</h1><span>{name} · موظف إداري مفوض</span></div>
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
